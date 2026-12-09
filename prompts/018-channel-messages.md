# 018 — Channel messages

## Goal

The conversation works:

- a list (newest at the bottom, grouped by author and day, 50 per page, older pages on scroll with no jump);
- a composer (grows to six lines; Enter sends on a keyboard; the draft kept per channel);
- optimistic sending that shows "Enviando…" and then is simply there;
- a failed send shows "No enviado" with Reintentar and Descartar, and survives a reload;
- messages arrive live through the one socket, and a reconnect refetches what was missed.

## Feature

**M2 — Channel messages.** Done when:

- two browsers exchange messages that appear in the other within a second;
- a message sent with the network off shows "Not sent" and goes out on Retry;
- a reload with the network off shows the conversation;
- budgets 5, 6, 7 and 9 pass;
- a name or picture changed in the second browser shows on that person's messages without a reload (from C5);
- a removed person's messages stay, under their name marked as a former member (from A6).

## Docs read and checked

- **The installed TanStack Query (5.108.7):** `useInfiniteQuery` with `maxPages`; the persister's `dehydrateOptions` (what is written to the device).
- **What M1 provides:**
  - `send_message()` stores an id once;
  - `message_created` (at commit) and `message_updated` carry the full message;
  - the page index serves "before (created_at, id)" in one index range (0.23 ms, 3,000 deep).
- **The browser:**
  - `field-sizing: content` for an auto-growing field is not in Firefox, so the composer grows by measuring its `scrollHeight`;
  - `overflow-anchor` (which keeps the view still when older messages are added above) is not in Safari, so the list keeps its place itself, before paint;
  - `(pointer: coarse)` tells a phone, where Enter adds a line.

## Code inspected

- **The channel page:** header, panel, archived line (C2–C5).
- **The shell (`_app.tsx`):**
  - joins up to 90 channel topics by difference (C2);
  - the resync after a reconnect;
  - `afterRestore()`: everything from the device is asked again once (C3).
- **`lib/realtime.ts`:** listen by topic and event, resync on rejoin.
- **The directory cache:** names, pictures and status for every author, kept current by `profile_changed`.
- **Budget 1 counts the channel page's chunk:** whatever the conversation needs on first paint is first-screen code.

## Decisions and assumptions

**Pages: `channel_messages(channel_id, before_created_at default null, before_id default null)`**, a new function.

- Runs as the caller; one request per page.
- Returns up to 50 messages as the app holds them (`private.message_json`, which M6 and O2 extend with files and mentions).
- Newest first, from before the given `(created_at, id)` with a row comparison, so the page index serves it.
- PostgREST's `or()` filters would read past the rows they skip.
- Opening a channel is this one request (budget 8).

**The cache.**

- **`['messages', channelId]`**, an infinite query:
  - pages of 50, older ones on demand;
  - `maxPages` 20 (1,000 messages) in memory;
  - only the newest page of each channel is written to the device, so the persisted cache stays small, and reopening paints the newest 50 at once.
- **Live:**
  - `message_created` and `message_updated` are written into the newest page by id. Writing by id means the sender's own echo does not duplicate (AGENTS §11).
  - The sidebar's row for that channel (preview, last activity) is updated through a function the channels feature exports.
- **After a reconnect:** the open channel's query is refetched; every other channel's is marked stale, so it is refetched when opened.

**Sending (budget 6).**

- On Send, the message goes into a persisted **outbox** (`['messages', 'outbox']`) with an id made in the browser, state `sending`. It is on screen in the same frame.
- `send_message()` is called. Success removes it from the outbox, once the stored message is in the page cache. A failure marks it `failed`.
- **The list shows** the page cache plus my outbox entries for this channel, merged by id.
- **States on screen:**
  - `sending`: dimmed, with "Enviando…" read aloud;
  - `failed`: "No enviado" with **Reintentar** and **Descartar** (word and icon, not colour alone).
- **The outbox is persisted, so a failed message survives a reload.**
  - An entry still `sending` at load time becomes `failed`: its request is gone with the old page.
- **Reintentar** sends the same id again, so it goes out exactly once (M1).
- **When the browser comes back online**, failed messages are sent again automatically ("the connection returns: waiting messages are sent"). Reintentar works at any time.
- **Sending is always attempted** (`networkMode: 'always'`). Offline it fails at once into "No enviado" instead of pausing invisibly.

**The list.**

- **Order:** newest at the bottom.
- **Day separators:** "Hoy", "Ayer", or the date in the person's language (`Intl`).
- **Grouping:** consecutive messages from one author within 5 minutes show the name, picture and time once.
- **Removed authors:** their name keeps a quiet "Antiguo miembro" badge.
- **Deleted messages** read "Mensaje eliminado" (M4 adds deleting).
- **Text:**
  - kept as typed (line breaks, `pre-wrap`);
  - long words wrap;
  - `http(s)://` links become links (opening in a new tab, `noopener noreferrer`);
  - nothing else is markup.
- **Scrolling:**
  - opening a channel shows the bottom;
  - a sentinel at the top loads the previous page, and the scroll position is corrected in a layout effect before paint, so nothing moves (budget 7);
  - a new message keeps the view at the bottom only if it was there;
  - otherwise a "Mensajes nuevos" control appears, and pressing it goes down;
  - my own sends always go to the bottom.
- **Empty:** "Aún no hay mensajes. Escribe algo."; a skeleton only on a first open with nothing cached.
- **Rows are memoized by id,** so a new message re-renders one row (budget 9).

**The composer.**

- **Size:** grows to six lines, then scrolls; text is at least 16 px, so an iPhone does not zoom.
- **Keys:**
  - with a keyboard (`pointer: fine`), Enter sends and Shift+Enter adds a line;
  - on a phone (`pointer: coarse`), Enter adds a line and the button sends.
- **Drafts:** kept per channel in `localStorage` (one key) until sent; emptied on sign-out with the rest of the device's data.
- **Unavailable:**
  - in an archived channel, a line instead of the composer;
  - in a direct message with someone removed, likewise ("No puedes escribir aquí: {name} ya no está en FMRoom.", M3 checks it).

**No connection.** A slim "Sin conexión" line under the header while the browser is offline. Cached content stays readable; sends wait as "No enviado".

## What this task teaches

- **The persisted cache, and optimistic writes that survive a reload.**
  - The usual TanStack optimistic pattern (`onMutate` into the query, roll back on error) keeps the pending text only in a mutation, which is lost or paused out of sight on reload.
  - An outbox in the persisted cache makes "sending" and "failed" data: the list draws them, a reload restores them, and Retry resends the same id.
  - The browser-made id, together with `on conflict do nothing` (M1), makes "send again" safe.
- **Infinite queries and keyset pages.**
  - Each page asks for "the 50 before the oldest I have". `maxPages` caps memory, and only the newest page is persisted.
  - Live events patch the newest page by id.
  - A reconnect refetches, because the socket is a speed-up, not the record.
- **Keeping the view still while content is added above it.**
  - The browser's scroll anchoring is missing in Safari, so the list measures `scrollHeight` before and after older messages arrive and adds the difference to `scrollTop` in a layout effect, before the frame is painted.
  - The Layout Instability API then sees no shift (budget 7).

## Files to touch

- **`CLAUDE.md`:**
  - the functions table (`channel_messages`);
  - the What happens rows the app now shows (no connection, a send that fails);
  - box and log.
- **Database:** `supabase/migrations/<new>_channel_messages.sql`; `supabase/tests/database/messages.test.sql` (pages); `web/src/lib/database.types.ts`.
- **`web/src/features/messages/`:**
  - `api.ts` (`getPage`, `sendMessage`);
  - `queries.ts` (the page query, the outbox, the live patch, resync);
  - `mutations.ts` (send, retry, discard);
  - `group.ts` (days and author groups), `linkify.ts`, `drafts.ts`, with tests;
  - `components/MessageList.tsx`, `MessageRow.tsx`, `Composer.tsx`, with tests.
- **`web/src/features/channels/queries.ts`:** `noteMessage()` for the sidebar row.
- **Routes:** `web/src/routes/_app.c.$channelId.tsx` (list, composer, no-connection line); `web/src/routes/_app.tsx` (message topics, resync, back online).
- **`web/src/lib/`:**
  - `format.ts` (time, day label);
  - `use-online.ts`;
  - `query.ts` (persist only the newest page; drafts and outbox emptied on sign-out);
  - `i18n/{es,en}.ts`.
- **Tests:** `web/e2e/messages.spec.ts`; `web/e2e/build.spec.ts` (the conversation offline).
- **`AGENTS.md`:** lessons, and the measured budgets.

## Data model changes

- **New function:** `channel_messages(channel_id, before_created_at, before_id)`, run as the caller: up to 50 messages before the given point, newest first, as the app holds them.
- **In the browser only:** the send state `sending` and `failed` (already in the data model) lives in a persisted outbox.

## Requirements

1. Branch `feat/m2-messages` from M1; `CLAUDE.md`.
2. Migration and pgTAP:
   - pages of 50 in order;
   - "before" a point continues exactly where the previous page stopped, with ties on `created_at` broken by id;
   - non-members, invited and removed people get nothing; `anon` refused.

   Then advisors, types, and the plan as a member (one index range).
3. The messages feature, the composer, the list, the shell's message topics, resync and back-online resend, the channel page.
4. Vitest:
   - grouping (author, five minutes, days);
   - links (only `http(s)`, punctuation at the end left out, nothing else rendered);
   - drafts;
   - merging the outbox with the pages;
   - the live patch (by id, no duplicate, an edit replaces);
   - a `sending` entry restored as `failed`;
   - the composer's keys (keyboard and phone), growth and draft;
   - a row in each send state, with Reintentar and Descartar;
   - "Mensajes nuevos";
   - the empty line;
   - a former member.
5. Playwright, with two browsers, on fresh people and a fresh channel:
   - **The Done when's exchange:** each message appears in the other browser within a second, both ways.
   - **Network off:** a send shows "No enviado", survives a reload, and goes out exactly once when the network returns. A send the server refuses (intercepted) shows "No enviado", and Reintentar sends it once.
   - **Offline reload:** on the production build, the conversation shows.
   - **Budgets:**
     - 5: a channel seen before paints in under 100 ms;
     - 6: my message is on screen in the frame after Enter, and the server confirms within about 300 ms;
     - 7: no layout shift while older pages load;
     - 9: scrolling back through 500 messages makes no task over 50 ms. Measured with `PerformanceObserver` on the production build, throttled at 4× CPU.
   - **Names:** a name changed in the other browser shows on their messages live. A removed person's messages show "Antiguo miembro".
   - **Links and text:** a link opens and a `<b>` stays text.
   - **Keys:** Enter and Shift+Enter at 1280; Enter adds a line at 360, where the button sends.
   - **Layout:** no sideways scroll at 360 and 1280, with a 4,000-character word; screenshots in both themes.
6. Budget 1 measured (the list and composer join the first screen). All checks; one pass by hand in two browsers; docs, box, log, commits.

## Safety notes

- No message text is logged, anywhere.
- The outbox and drafts are on the device like the cache, and are emptied with it on sign-out and on a change of person.
- Links open with `noopener noreferrer`; nothing in a body is ever HTML.
- Test texts are invented.

## Speed budgets affected

- **Budget 1:** the conversation's code is in the first screen.
- **Budgets 5, 6, 7, 8, 9:** each measured as above, and written into the log.

## Acceptance criteria

The Done when above, with the budgets' numbers. The shared checks pass.

## Manual test steps

1. `supabase db reset`; `cd web && npm run dev`.
2. Ana in one browser and Beto in another, both in `general`: the seeded messages, grouped, with "Ayer" or a date.
3. Ana types and presses Enter: her message is there at once; Beto has it within a second. Shift+Enter makes a second line.
4. Beto scrolls up a little; Ana sends: Beto sees "Mensajes nuevos"; pressing it goes down.
5. Ana's DevTools → Network → Offline; send "sin red": "No enviado". Reload: still there. Online: it goes out; Beto has it once.
6. A link in a message opens in a new tab; `<b>hola</b>` shows as typed.
