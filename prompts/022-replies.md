# 022 — Replies

## Goal

Answer a message, and have the answer carry a short quote of it:

- **Responder** in a message's actions. The composer shows "Respondiendo a {name}" with a line of the original; Escape or ✕ gives up.
- **The sent reply** shows the quote above its text, in every open app.
- **Pressing the quote** goes to the original, loading what is missing in one request however far back it is. The original is marked for a moment and takes the focus.
- **If the original is deleted,** the quote reads "Mensaje original eliminado", live.

## Feature

**M5 — Replies.** Done when:

- a reply shows its quote in both browsers;
- pressing the quote reaches an original that is three pages back.

## Docs read

- **What M1 provides:**
  - `messages.reply_to_id`, with an index on it;
  - `send_message()` takes `p_reply_to_id` and refuses a message from another channel (`22023`, `reply_elsewhere`);
  - `private.message_json()`, run with the caller's rights, is what every page, every send and every event returns.
- **The installed TanStack Query:**
  - an infinite query's pages can be written with `setQueryData` (pages and `pageParams` together);
  - `maxPages` applies only to `fetchNextPage`.
- **`Element.scrollIntoView({ block: 'center' })`** and `focus({ preventScroll: true })`: supported everywhere we target.

## Code inspected

- **The list:**
  - keeps its place when older pages arrive (budget 7);
  - `useLongPress` and the one actions menu (M4).
- **The composer** has an editing mode with its own line above the field (M4). A reply uses the same place.
- **`withMessage()`** replaces a message by id in the cached pages, for live edits and deletes.
- **The outbox entry** is a whole message: the optimistic reply needs its quote too.
- **`CACHE_VERSION`** is `v2`.

## Decisions and assumptions

**The message as the app holds it gains `reply_to`:** `{ id, author_id, body, created_at, deleted }`, or `null`.
- `body` is the original's first 140 characters, empty once it is deleted.
- It is built by `private.message_json()`, so pages, sends and live events all carry it, and the other browser draws the quote with no extra request.
- **Privacy:** a reply and its original are always in the same channel (M1 refuses otherwise), so whoever can read the reply can read the quote.
- The data model's JSON example and its line change first.
- Rejected: the app looking the original up in its cache. An original three pages back is not in the cache, and the quote would show nothing.

**Keeping quotes current:** when the original is edited or deleted, the `message_updated` event already reaches every app in the channel. `withMessage()` now also updates the quote of every cached reply to it. A page fetched later is current anyway.

**Reaching the original in one request:** a new `channel_messages_through(channel_id, before_created_at, before_id, through_id)`.
- It runs as the caller, like `channel_messages()`.
- It returns every message older than the cursor (the oldest one loaded), down to and including the original.
- It is rounded up to a whole number of pages of 50, so the next "load older" still works.
- Capped at 1,000 (20 pages).
- An original I cannot read, or one in another channel, returns nothing.
- The app splits the rows into pages of 50 and appends them to the conversation's cache, then scrolls to the original.
- Rejected: calling `channel_messages()` page after page until it appears, three requests in a row for three pages ("a waterfall is a bug", AGENTS.md §11).
- Beyond 1,000 messages: "Ese mensaje está demasiado atrás." Rare, and it keeps the request bounded.

**The quote in a row:**
- above the text, a quiet block with a line on its start side: the original author's name, then up to two lines of its text;
- the whole block is one button, "Ir al mensaje de {name}";
- deleted, it reads "Mensaje original eliminado" and is not a button.
- **Going there:** the original scrolls to the middle and takes the focus (`tabIndex={-1}` on every row; not in the tab order). It is marked with the selected tint, which fades with opacity only, as the motion rules require. The mark lasts 1.5 s; under reduced motion it appears and goes with no fade.

**Responder:**
- First in the actions (as `/design-system` already shows it), for any sent message that is not deleted, where I may write:
  - not archived;
  - in a direct message, not with a removed person.
- The composer's line reads "Respondiendo a {name}" with the original's text on one line, and a ✕ ("Cancelar respuesta"). Escape gives up.
- Starting an edit ends a reply, and the other way round.
- The draft is kept.

**Sending a reply** goes through the outbox like any send.
- Its optimistic quote is built from the original in the cache.
- A retry sends the same `reply_to_id`.

**`CACHE_VERSION` becomes `v3`.** The message's shape changed, and old cached messages lack `reply_to`. The code also reads a missing one as `null`.

## What this task teaches

- **Postgres (1): building a nested shape in the database.**
  - `message_json()` adds the quote with one primary-key lookup per message (`jsonb_build_object` around a subquery). A page of 50 is still one request, and the plan stays an index scan.
  - In MongoDB terms, it is a `$lookup` to the same collection, done where the data is, instead of a second request from the client.
- **Keyset pagination (1): "everything between here and there" in one range.**
  - The original's `(created_at, id)` is the far end of the same index range the pages already use.
  - The count to a page boundary is one more scan of that range.
  - Rejected: offset ("the page this message is on"), which shifts as messages arrive.

## Files to touch

- `CLAUDE.md`: the message JSON and its line; `channel_messages_through()` in the functions table; the box and the log.
- `supabase/migrations/<new>_replies.sql`: `message_json()` with `reply_to`; `channel_messages_through()`.
- `supabase/tests/database/replies.test.sql` (new).
- `web/src/lib/database.types.ts` (regenerated); `web/src/lib/query.ts` (`v3`).
- `web/src/features/messages/`:
  - `api.ts`: `Message.reply_to`, `getThrough`;
  - `thread.ts`: quotes kept current, pages appended;
  - `queries.ts`: `loadThrough`;
  - `mutations.ts`: send with a quote;
  - `actions.ts`: `reply`, and "may write";
  - `components/MessageRow.tsx`: the quote, the mark, `tabIndex`;
  - `components/MessageList.tsx`: going to a message;
  - `components/Composer.tsx`: the reply line;
  - `message-actions.tsx`: Responder.
- `web/src/routes/_app.c.$channelId.tsx`: the reply state, the quote's press.
- `web/src/lib/i18n/es.ts` and `en.ts`.
- Tests:
  - `thread.test.ts` (or the existing tests), `actions.test.ts`, `Conversation.test.tsx`;
  - `web/e2e/replies.spec.ts` (new).
- `AGENTS.md` §11.

## Data model changes

- **"A message as the app holds it":** `reply_to: { id, author_id, body (first 140 characters, empty once deleted), created_at, deleted } | null`.
- **A new function,** `channel_messages_through(channel_id, before_created_at, before_id, through_id)`, written into the functions table.
- No table, permission or topic changes.

## Requirements

1. **The migration:**
   - `create or replace private.message_json()` adds `reply_to` (null without one);
   - `channel_messages_through()`, run as the caller, with `execute` for `authenticated` only.
2. **pgTAP:**
   - a reply's JSON carries the quote, its body cut to 140 characters;
   - once the original is deleted, `deleted` is true and the body empty;
   - `channel_messages_through()`:
     - reaches an original 120 messages back with 150 rows (3 pages), newest first, continuing the cursor;
     - stops at 1,000;
     - gives nothing for a non-member, for an original in another channel, and for a removed person;
   - `anon` cannot run it.
   - A page of `channel_messages()` with replies is still one index range: checked in the plan by hand.
3. **The app:**
   - Responder in the menu;
   - the reply line in the composer;
   - an optimistic reply with its quote;
   - the quote in rows;
   - the quote's press loads through and goes, with the mark and the focus;
   - live quote updates on edits and deletes;
   - "Mensaje original eliminado".
4. **Every new word in both dictionaries:** Responder, Respondiendo a {name}, Cancelar respuesta, Ir al mensaje de {name}, Mensaje original eliminado, Ese mensaje está demasiado atrás.
5. **Playwright** (fresh people and channels):
   - **The Done when:**
     - Ana answers Beto's message from the menu;
     - the reply shows its quote (Beto's name and text) in both browsers within a second.
     - In a channel with the original then 160 later messages and a reply as the newest, pressing the quote makes exactly one request, `channel_messages_through`, and the original is on screen, focused and marked.
   - Deleting the original turns the quote into "Mensaje original eliminado" in both browsers live; editing it updates the quote.
   - Escape gives up a reply and the draft stays; Responder is absent in an archived channel.
   - The reply line and a quote fit at 360 and 1280 in both themes; a 4,000-character original's quote stays within two lines.
   - Budgets 7 and 9 re-run.

## Safety notes

None beyond the usual: local stack, invented text, fresh people.

## Speed budgets affected

- **1:** the quote, the reply line and the going-to logic are first-screen code (the row and the composer). Measured with `npm run size`.
- **7:** a quote is part of its row from the first paint (it comes with the message), so nothing moves when it is drawn.
- **8:** going to a quoted message is one request; opening a channel is unchanged.
- **9:** rows with a quote: the budget test runs with replies among its 500 messages.

## Acceptance criteria

- M5's Done when.
- It works at 360 and 1280; every new string is in both dictionaries.
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass.
- `supabase db reset` rebuilds from zero, and `supabase test db` passes.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- `explain analyze` as an ordinary person, for a page of `channel_messages()` with replies and for `channel_messages_through()` 1,000 back.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e`, twice, with the disk watched.
- One pass by hand in two browsers, then `supabase db reset`.

## Manual test steps

1. `supabase db reset`, `cd web && npm run dev`. Ana and Beto in `general`.
2. Ana: "…" on Beto's "¿Dónde subimos los masters?", Responder. The line shows "Respondiendo a Beto" and his text. Type and send. Both see the reply with his quote.
3. Beto: press the quote. His message is marked for a moment.
4. Beto deletes his original. The quote reads "Mensaje original eliminado" in both.
5. Ana: Responder, then Escape. The line goes and her draft stays.
