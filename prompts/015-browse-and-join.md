# 015 — Browse and join

## Goal

`/browse` lists every public channel I am not in, with its name, topic and member count, a filter, and a Join button. Joining takes me into the channel. A channel's header shows its member count, kept current live, so someone joining shows for the people already there without a reload.

## Feature

**C4 — Browse and join.** Done when: "a second person joins a public channel from Browse and it appears in their sidebar at once and in the first person's member list without a reload."

**The member list is C5's panel.** Here "the first person's member list" is the member count in their channel header. That count comes from `my_channels()` and refreshes on the `channel_changed` event, so no extra request is made when a channel opens (budget 8). C5 makes the count the button that opens the list of names, fetched only on that press.

## Docs read and checked

Nothing new from outside. Checked in the code:

- **PostgREST** could embed a count (`channel_members(count)`), but it cannot exclude "channels I am in" in the same request. A database function does both in one request.
- **The design system:** `Input`, `Button`, `Skeleton`, `PageHeader`, `IconLink`.

## Code inspected

- **The C1 policies:**
  - anyone active may join a public, non-archived channel themselves;
  - everyone active sees public channels and their members (so the counts are readable);
  - `channel_changed` goes to `channel:<id>` when its members change.
- **`my_channels()` (C2)** has no member count. Its body will be replaced by M1, O1 and O2.
- **The sidebar's live wiring (C2)** refetches `my_channels()` on `channel_changed` and `membership_changed`.
- **`/browse`** is a placeholder.

## Decisions and assumptions

**`browse_channels()`**, a new function run as the caller, one request.

- Returns public, non-archived channels I am not in: id, name, topic and member count.
- Ordered by name, ignoring case.
- Invited and removed people get nothing (the policies decide); `anon` cannot call it.

**`my_channels()` gains `member_count`.** A function's columns cannot be changed in place, so it is dropped and created again in the same migration, with the same grants. M1, O1 and O2 then replace the body with these columns.

**The Browse page, at 360 px first.**

- The header; a filter field ("Filtrar canales", matching name and topic without accents or capitals).
- One row per channel:
  - its name, its topic (up to two lines), "N miembros";
  - a "Unirse" button (secondary; at 360 px it stays on the row's right).
- Rows are 44 px or taller, and long names and topics wrap or clip without pushing the button out.
- **States:**
  - first load: a skeleton shaped like the rows;
  - none to join: "No hay canales para unirte." (the spec's line);
  - a filter with no match: "Nada coincide.";
  - cached rows show at once and are refreshed quietly.

**Joining.**

- Insert my membership (C1's policy), then put the channel into the sidebar's cache, as a member with the count plus one, and open it (`/c/<id>`).
- "With its history": the channel page shows what exists (messages arrive in M2).
- **Errors** (the channel was archived or made private meanwhile, no connection) show a toast and refresh the list.
- **Focus:** Join takes you to the channel's heading, like Create.

**The channel header** shows "N miembros", with a people icon, for channels and not direct messages. It is quiet text now; C5 makes it a button.

**Live.**

- My own join reaches my other devices through `membership_changed` (C1, C2).
- For the people already in the channel, `channel_changed` refetches `my_channels()`, and their header's count goes up.
- Browse itself is refreshed when opened and on return to the tab. It is not live, so a channel created by someone else appears on the next visit.

## What this task teaches

- **Changing a function's columns means dropping it.** `create or replace` keeps a function's signature and return type. Adding a column changes the return type, so the migration drops `my_channels()` and creates it again, granting the same rights.
  - It is the database's version of an API version bump. The app's generated types change in the same task, and the compiler points at every caller.
- **An "anti-join" belongs on the server.** "Public channels I am *not* in" is `not exists (…)` in SQL.
  - Done in the browser, it would download every public channel and every membership row.
  - PostgREST's filters cannot express it, so a small function runs it with my own rights.
  - In MongoDB it would be a `$lookup` plus a `$match` on an empty array: the same idea, written as a pipeline.

## Files to touch

- **`CLAUDE.md`:** the functions table (`browse_channels`, `member_count` in `my_channels`); C4's Done when note; box and log.
- **Database:** `supabase/migrations/<new>_browse.sql`; `supabase/tests/database/browse.test.sql`; `supabase/tests/database/my_channels.test.sql` (the count); `web/src/lib/database.types.ts` (generated).
- **`web/src/features/channels/`:**
  - `api.ts` (`getBrowse`), `api-writes.ts` (`joinChannel`), `queries.ts` (`browseQuery`), `mutations.ts` (`useJoinChannel`), `sidebar.ts` (the filter for browse rows);
  - `components/BrowseList.tsx` and its test; `components/ChannelHeader.tsx` (the count).
- **Routes:** `web/src/routes/_app.browse.tsx`, `web/src/routes/_app.c.$channelId.tsx`.
- **Other:** `web/src/lib/i18n/{es,en}.ts`; `web/e2e/browse.spec.ts`; `AGENTS.md` (the drop-and-create lesson).

## Data model changes

- **New function:** `browse_channels()` (run as the caller): public, non-archived channels I am not in, with name, topic and member count, by name.
- **`my_channels()`:** gains `member_count`.

## Requirements

1. Branch `feat/c4-browse` from C3; `CLAUDE.md`.
2. Migration and pgTAP:
   - `browse_channels()` returns exactly the public, non-archived channels I am not in, with the right counts;
   - private, archived and my own channels are left out;
   - invited and removed people get nothing; `anon` refused;
   - `my_channels()` counts members, a direct message counting two.

   Then advisors, types, and plans as a seeded person.
3. The API, query, mutation, list component, page, header count.
4. Vitest:
   - the list's rows, the plural count, the filter without accents, the empty and no-match lines, the skeleton, Join calling back;
   - the join's cache write;
   - the header count, absent for a direct message.
5. Playwright:
   - **The Done when:**
     - person A has a fresh public channel open ("1 miembro");
     - person B finds it in Browse, filters to it, joins, and lands in it with it in the sidebar;
     - A's header reads "2 miembros" without a reload.
   - **Browse leaves things out:** Caro sees `produccion` (public, not hers) and not `direccion`, `general` or any private channel.
   - **Opening a channel** still makes no request but its page's (budget 8: no member request).
   - **Layout:** no sideways scroll at 360 and 1280 with a long name and topic; screenshots in both themes.
6. All checks; one pass by hand; docs, box, log, commits.

## Safety notes

- Both functions run as the caller and open nothing new.
- Local stack only; invented names.

## Speed budgets affected

- **Budget 1:** the header's count is a few bytes; Browse is a lazy page.
- **Budget 8:** Browse is one request, and opening a channel adds none.

Measured.

## Acceptance criteria

The Done when as above (the member list through the header's live count, the list itself in C5), and the shared checks.

## Manual test steps

1. `supabase db reset`; `cd web && npm run dev`.
2. Sign in as Caro, "Explorar canales": `produccion` with "Mezclas y masters" and "2 miembros". Type "PRODUCCIÓN": it stays.
3. Sign in as Ana in another browser and open `produccion`: "2 miembros".
4. Caro presses "Unirse": she is in `produccion`, and it is in her sidebar. Ana's header now says "3 miembros".
5. Caro's Browse: "No hay canales para unirte."
