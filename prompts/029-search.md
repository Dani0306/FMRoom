# 029 — Search

## Goal

Find any message or file I can read:

- **One field** on `/search` (the sidebar's "Buscar «…» en los mensajes" already opens it with the words).
- **Two tabs:** Mensajes and Archivos.
  - Newest first, 50 at a time, with "Ver más resultados".
  - Each result shows its conversation, its author and its date, and marks what matched.
- **"Solo en #canal"** narrows the search to the conversation I came from.
- **Matching:** words match without regard to accents or capitals ("cancion" finds "canción") and by the start of a word ("canc" finds it too). A file name matches on any part ("trato" finds "Contrato-final.pdf").
- **Pressing a result** opens its conversation at that message, up to 1,000 messages back as a quote does (decided in the panel: older results say they are too far back; jumping to any message is in Later).
- **Only what I can read:** `search()` runs with my own rights, so the read policies decide.

## Feature

**O5 — Search.** Done when:

- a search finds a seeded message by an unaccented word, and a file by part of its name, in under 300 ms locally with 50,000 seeded messages;
- it returns nothing from a private channel I am not in.

## Docs read

- **PostgreSQL 17, full text search:**
  - `to_tsvector('simple', …)` splits words with no stemming and no stop words, which suits two languages in one column (decided in CLAUDE.md);
  - `to_tsquery` with `:*` matches the start of a word, `&` requires every word;
  - a GIN index on a `tsvector` answers `@@`.
- **PostgreSQL, `unaccent`:**
  - the one-argument `unaccent(text)` is only `stable`, because it reads the default dictionary;
  - the two-argument `unaccent('extensions.unaccent'::regdictionary, text)` names its dictionary, so a wrapper declared `immutable` may be used in a generated column and an index (AGENTS.md §11 warns of exactly this).
- **PostgreSQL, `pg_trgm`:** a GIN index with `gin_trgm_ops` answers `like '%part%'` for patterns of 3 characters or more. Shorter patterns fall back to a scan, which is cheap on `attachments`.
- **Installed locally:** `unaccent` 1.1 and `pg_trgm` 1.6 are available, not yet installed. Supabase puts extensions in the `extensions` schema.
- **The Supabase changelog:** nothing about full text search or these extensions.

## Code inspected

- **`/search`** is an empty page that already takes `q`; the sidebar sends it.
- **`public.messages`** grants `select` column by column (M1), so a new `search` column is unreadable through the API with no extra step ("never sent to the browser", as the data model says).
  - Its read policy is `private.is_active()` and `private.is_member(channel_id)`, so a query over many rows pays that check per row. Measured below.
- **M5's `openQuote(messageId)`** in the conversation page: `channel_messages_through()` loads everything down to a message, up to 1,000 back, then goes to it and marks it; beyond that, "too far back".
- **The persisted cache** (`keepNewestPages()`) already leaves `['files', …]` out; search results are left out the same way (they are a moment's answer, not something to paint offline).
- **Design system:** `Tabs`, `Input` with an icon, `Checkbox`, `Skeleton`, `EmptyState`, `PageHeader`. There is no component for marked text yet.
- **`lib/format.ts`** formats dates and sizes.

## Decisions and assumptions

- **The body's words are indexed, with no column** (found while building: `public.messages` grants `select` column by column, and `channel_messages()`, run as the caller, passes the whole row `m`, which Postgres checks as reading every column; a new `search` column without a grant made it fail with "permission denied", and with a grant it would be readable through the API):
  - a GIN expression index on `to_tsvector('simple', private.fold(body))`, which `search()` repeats exactly;
  - `private.fold(text)` is `lower(unaccent('extensions.unaccent', text))`, declared immutable;
  - a deleted message's emptied body leaves an empty vector, so it is never found.
- **The query is built in SQL from the words typed:**
  - folded the same way, split on anything that is not a letter or a digit, each word quoted and given `:*`, joined with `&`;
  - nothing the person types reaches `to_tsquery` as syntax (quotes, `!`, `&`, `:` are separators), so no input can make it fail;
  - fewer than 2 letters in all returns nothing.
- **Files:**
  - `attachments` of a message that is not deleted, kinds `image` and `file`;
  - voice notes are left out: their names are the app's ("nota-de-voz.m4a"), so any search for "nota" would list them all;
  - a trigram GIN index on `private.fold(file_name)`, matched with `like '%…%'` on the folded words (all of them, any part).
- **`search(query, channel_id, kind, before_created_at, before_id)`:**
  - runs as the caller (`security invoker`), so the read policies decide;
  - `kind` is a new fixed set, `search_kind` (`messages`, `files`);
  - newest first by `(created_at, id)`, 50 a page, keyset (as the conversation pages);
  - rows carry the message's id, channel, author, time and body, and for a file its id, name, kind, type and size;
  - the conversation's name and the person's name come from the cached sidebar and directory, as everywhere else (no join for them);
  - a result in a conversation the sidebar does not know (one I left, say) cannot come back, since the policy needs membership.
- **The page:**
  - the field updates `q` in the address (replace, after 250 ms), so a reload or Back keeps the search;
  - the tab is `tab=files` in the address;
  - "Solo en #canal" appears when the search was opened from a conversation (`in=<channel id>`, sent by the sidebar when a conversation is open) and is off at the start.
- **What a result shows:**
  - its conversation (`#name`, or the person for a direct message), its author and its day and time (`lib/format.ts`);
  - for a message, up to three lines of text around the first match, each match marked;
  - for a file, its name with the match marked, its type and size.
- **Marking happens in the browser:**
  - `markMatches(text, words)` folds each character the same way (NFD, accents dropped, lower case), keeping each one's place, and marks the starts of words for messages, and any part for file names;
  - the mark is a new design-system piece, `Highlight` (a `<mark>`, the selected tint and a heavier weight, never color alone), shown on `/design-system`.
- **States:** a skeleton shaped like results on the first load; "Nada encontrado." for none; nothing below the field until 2 letters are typed; a network failure shows the usual line with Reintentar.
- **Results are memory only:** not written to the device (`keepNewestPages()` leaves `['search', …]` out) and not live (a search is asked again when it is typed again).
- **Opening a result** goes to `/c/$channelId?at=<message id>`. The conversation page, when `at` is present, runs M5's `openQuote(at)` once its newest page is there, then drops `at` from the address. It reaches 1,000 messages back, as quotes do (decided in the panel).
- **Assumption:** archived conversations are searched (still readable), and so is a direct message with a removed person.

## What this task teaches

- **Postgres full text search.**
  - A `tsvector` is the list of a text's words, kept beside it and indexed with GIN (an inverted index: from each word to the rows that have it). A `tsquery` with `:*` finds words by their start.
  - Accents are removed before both, by a wrapper that tells Postgres the result never changes (`immutable`), which an index needs.
  - In MongoDB this is a `$text` index, which stems by one language per index; the `simple` configuration does not stem, so Spanish and English sit in one column without either being cut wrong.
  - Rejected: `ilike '%word%'` over bodies (no index can serve it at 50,000 messages) and a search service (another vendor).
- **Trigrams.** A file name matches on any part, which a word index cannot do. `pg_trgm` indexes every three-letter piece, so `like '%trato%'` uses an index. Rejected: a second `tsvector` for names, which would only match starts.
- **Reading a plan as a person.** `explain analyze` as an ordinary member, with 50,000 messages, shows whether the GIN index and the policy check per row stay inside 300 ms. The plan is in the log.

## Files to touch

- `supabase/migrations/<new>_search.sql`: the extensions, `private.fold()`, `messages.search` and its index, the trigram index, the `search_kind` type, `private.search_query()`, `public.search()`.
- `supabase/tests/database/search.test.sql` (new).
- `web/src/features/search/`: `api.ts`, `queries.ts`, `match.ts` (+ test), `components/SearchResults.tsx` (+ test).
- `web/src/routes/_app.search.tsx`: the page; `web/src/routes/_app.c.$channelId.tsx`: `at`.
- `web/src/features/channels/components/Sidebar.tsx`: `in` on the search row.
- `web/src/components/ui/Highlight.tsx`, `web/src/features/design-system/Showcase.tsx`.
- `web/src/lib/query.ts` (leave `['search', …]` out); `web/src/lib/i18n/es.ts`, `en.ts`.
- `web/e2e/search.spec.ts` (new).
- `CLAUDE.md` (data model), `AGENTS.md` §8, §11.

## Data model changes

Written in `CLAUDE.md` first:

- **`messages.search`:** the folded words of the body (accents and capitals removed, no stemming), generated by the database, indexed; never sent to the browser.
- **New fixed set `search_kind`:** `messages`, `files`.
- **`search(query, channel_id, kind, before_created_at, before_id)`:**
  - run as the caller;
  - matches words by their start without regard to accents or capitals; file names (pictures and files, not voice notes) on any part;
  - newest first, 50 a page by `(created_at, id)`;
  - only what my read policies let me see.

## Requirements

1. **Migration:**
   - `create extension unaccent, pg_trgm with schema extensions`;
   - `private.fold()` (immutable, `search_path = ''`, `execute` for `authenticated`, since the indexes and policies run as the caller);
   - the column and GIN index; the trigram index on `attachments`; `search_kind`;
   - `private.search_query(text)` builds a safe `tsquery` or null;
   - `public.search()` with `execute` for `authenticated` only.
2. **pgTAP (`search.test.sql`):**
   - accents and capitals both ways; the start of a word; several words all required;
   - a deleted message never found;
   - a file by any part of its name, a voice note never, a deleted message's file never;
   - "this channel only"; newest first; 50 a page and the next page by the cursor;
   - fewer than 2 letters nothing; quotes, `&`, `!`, `:*`, `(` and a lone `'` never raising an error;
   - **only what I can read:** a member of a private channel finds it; a non-member, a company admin who is not a member, an invited and a removed person find nothing there, and anon is refused; a direct message's two people only;
   - the `search` column is refused through the API.
3. **Speed:** with 50,000 messages in one channel I am in, `explain analyze` as that member for a rare word, a common word and a file part. Each runs under 300 ms with the indexes used, and the plan goes into the log.
4. **`features/search`:** `searchMessages()` and `searchFiles()` (`api.ts`, one RPC each page); `useSearch(kind, words, channelId)` (an infinite query, memory only, `staleTime` 30 s); `markMatches()`.
5. **The page:**
   - `PageHeader` "Buscar", the field (an `Input` with the search icon, focused when it opens empty);
   - `Tabs` Mensajes and Archivos; the "Solo en #canal" `Checkbox` when `in` is set;
   - results as a list of links (44 px or more), "Ver más resultados" when a page was full;
   - the states above;
   - at 360 px one column; long names and words wrap and never scroll the page sideways.
6. **The conversation page:** with `at`, once the newest page is loaded, it goes to the message as a quote press does (marked for a moment, focused), and then removes `at` from the address (replace).
7. **The sidebar:** the search row carries `in` when a conversation is open.
8. **Words in both dictionaries:** the page, the tabs, the filter ("Solo en #{name}"), the hint for 2 letters, the empty line, "Ver más resultados", the result's accessible name, "too far back" if kept.
9. **End-to-end (`search.spec.ts`):**
   - **the Done when:**
     - a fresh channel with 50,000 messages (written in one statement as the database owner, triggers off for the load, then deleted at the end);
     - "La canción nueva está lista" among them, and a file "Contrato-Final_2026.pdf";
     - `cancion` finds the message and `trato` finds the file, each timed through the API as its member under 300 ms;
     - a private channel the searcher is not in, holding the same words, returns nothing;
   - **through the page:**
     - typing marks the match;
     - the Files tab; "Solo en #canal";
     - pressing a result opens its conversation at that message (three pages back), focused and marked;
     - "Nada encontrado.";
     - fits at 360 and 1280 in both themes.

## Safety notes

None beyond the usual: the test data is invented, nothing leaves the local stack, and no search text is logged.

## Speed budgets affected

- **1:** the search page is a lazy route. The route tree gains the search params of `/search` and `/c/$channelId` (about 0.3 kB), and the sidebar's `in`. `npm run size` reports it.
- **6:** every send now computes the `tsvector` and updates one GIN index. Budget 6 is re-measured in the full run.
- **5, 7, 9:** the list is unchanged; `at` runs only when present.
- **Search itself:** the Done when's 300 ms, measured locally with 50,000 messages.

## Acceptance criteria

- O5's Done when, measured.
- The shared checks: 360 and 1280 px; both dictionaries; typecheck, lint, test, size; `supabase db reset` and `supabase test db`.

## Checks to run

- `supabase db reset`; `supabase test db`; `supabase db advisors`; `npm run types` then `npm run typecheck`.
- `explain analyze` as a member with 50,000 messages.
- From `web/`: typecheck, lint, `npm test`, `npm run size`, `npm run e2e` (twice, with the disk watched).
- A pass by hand.

## Manual test steps

1. `supabase db reset`, `cd web && npm run dev`, sign in as Ana.
2. In the sidebar's field, type `cancion` and press "Buscar «cancion» en los mensajes": Caro's seeded message "…el nombre de la canción…" is found, with "canción" marked.
3. Type `CANC`: the same. Type `xyz`: "Nada encontrado."
4. Open `general`, search from the sidebar again: "Solo en #general" appears; turning it on keeps only `general`'s results.
5. Press a result: `general` opens at that message, marked for a moment.
6. As Caro, write "presupuesto reservado" in `direccion` (private; Beto is not in it). As Beto, search `presupuesto`: nothing.
