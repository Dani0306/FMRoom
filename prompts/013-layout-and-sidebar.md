# 013 — The layout and the sidebar

## Goal

The app gets its frame. On a phone, one pane at a time: the list of my channels, then a conversation with a way back. From 768 px, the sidebar sits beside the conversation. The sidebar paints from the device at once and is refreshed by a single request, `my_channels()`.

## Feature

**C2 — The layout and the sidebar.** Done when: "the seeded channels show; a reload with the network off still shows them; the network tab shows one request for the sidebar."

## Docs read and checked

- **Realtime limits** (`supabase.com/docs/guides/realtime/limits`):
  - "Channels per connection": 100 on Free, Pro and Team. Joining more is refused with `too_many_channels`.
  - "Channel joins per second": 100 on Free, 500 on Pro, project-wide.
  - Messages per second: 100 on Free, 500 on Pro. Concurrent connections: 200 on Free, 500 on Pro.
  - "Beyond the Free and Pro Plan, you can customize your limits by contacting support."
- **The installed TanStack Router:** the pathless `_app` layout, its `Outlet` and `useRouterState`.
- **The design system:** `NavItem` (44 px sidebar rows with unread and mention counts and a description for screen readers), `Mark`, `Avatar`, `Skeleton`, `Input`; the sidebar is a `data-theme="dark"` island.

## Code inspected

- **`_app.tsx`** is the shell: the guard, the socket, the directory, my language. It renders only `<Outlet />` so far.
- **`/` sends to the last channel** (`lib/last-channel.ts`) or `/browse`.
- **`/c/$channelId`** is a placeholder that saves itself as the last channel.
- **`lib/realtime.ts`** joins a topic when something listens, but never leaves one.
- **The channel tables, the seed's three channels and one direct message** exist (C1).
- **The pages use `PagePlaceholder`**; Settings and Admin have their own headings.

## Decisions and assumptions

**`my_channels()`**: one database function, the whole sidebar in one request.

- It runs as the caller, so the policies still decide.
- One row per channel or direct message I am in:
  - the channel's id, kind, name, topic, archive time and last activity;
  - my role, notify level, last read time and join time;
  - for a direct message, the other person's id (their name and picture come from the cached directory);
  - the last message's preview and author, my unread count and my mention count.
- Ordered by last activity: the last message, or when I joined.
- **There are no messages yet:** preview and author are empty and both counts are 0. M1, O1 and O2 replace the function's body without changing its shape, so the app does not change when they arrive.

**Phones (under 768 px).**

- A new route, `/channels`, is the list: the sidebar filling the screen.
- `/` still opens the last channel, as the spec asks ("after sign-in the person lands in the last channel").
- Every other page shows only itself, with a back control to `/channels` in its header.
- From 768 px, `/channels` sends to `/`, and the sidebar is always beside the page.

**The sidebar** (forge black, 18 rem wide from 768 px), top to bottom:

- FMR's mark;
- the search field;
- "Explorar" and "Tareas";
- "Canales" (public and private; private ones with a lock that is also read aloud as "Privado");
- "Mensajes directos" (the other person's picture and name);
- at the bottom, my picture and name, opening Settings.

Each list is ordered by last activity.

**The search field filters the sidebar as you type**, by name, ignoring accents and capitals.

- Under the matches there is one row, "Buscar «…» en los mensajes", which opens `/search?q=…` (O5 builds that page).
- *Assumption:* the spec names "a search field" in the sidebar without saying what it searches; this does both.
- With no match, it says "Nada coincide." and keeps that one row.

**Archived channels are left out of the sidebar** (*assumption*). Their address still opens them, read-only (C5).

**Cached content first.**

- The sidebar paints from the persisted cache, then `my_channels()` refreshes it quietly.
- A skeleton shaped like the rows appears only when there is nothing cached yet.
- With no channel at all: "No estás en ningún canal." and one action, "Explorar canales".

**The channel page** (the conversation pane; messages arrive in M2):

- A header with the back control (phones only), a lock if private, the name (or the other person's name and picture), and the topic.
- An address that is not one of my channels shows "Este canal no existe o no estás en él." with "Explorar canales" as the way back, and is not remembered as the last channel.

**Live.**

- `membership_changed` on my `user:` topic, and the refetch after a reconnect, refresh `my_channels()`.
- Each channel's topic is joined for `channel_changed` (a rename, a topic, archiving), which refreshes it too. M2 adds messages to the same topics.
- `lib/realtime.ts` now also leaves a topic when nothing listens to it any more. That matters as channels come and go.

**The 100-topic cap.**

- The app joins `directory`, `user:<me>` and at most **90** channel topics: those of my 90 most recently active channels and direct messages. That leaves room for the two topics and future ones.
- Channels beyond 90 still show, and are refreshed when the app returns to the tab or reconnects, but not live.
- With about 50 people this needs someone in over 90 channels and active direct messages. It is written into `AGENTS.md` section 11 so a feature that adds topics counts them.
- **The join rate:** 50 people with 30 channels each, all reconnecting after a server restart, is about 1,500 joins. That takes 15 s on Free (100 per second) and 3 s on Pro (500). This is noted for P1, as one more reason for Pro at launch.

**Shared page header.** A new `components/PageHeader.tsx` (the title, plus the back control on phones), used by `PagePlaceholder`, Settings and Admin.

## What this task teaches

- **One request for a screen is a database function, not several queries.**
  - `my_channels()` joins my memberships, the channels and, later, the last message and the counts, on the server, in one round trip.
  - In Next.js you would gather this in a server component. With no server of our own, Postgres is that server, and the function runs with my own rights (`security invoker`), so the policies still apply.
  - The rejected alternative, PostgREST's nested select (`channel_members?select=…,channels(…)`), cannot compute unread counts or the last message.
- **Layouts in TanStack Router.**
  - `_app` is a pathless layout route: it has no address of its own and wraps every page with the shell, like a Next.js `layout.tsx` in a route group `(app)`.
  - Which pane shows on a phone comes from the current address (`useRouterState`), not from component state, so back, forward and a reload all land on the same pane. Next.js parallel routes would be the other way to have two panes, and TanStack has no equivalent; one layout and the address is simpler.
- **A cache that paints first.** The sidebar's query is persisted (S3), so a second open shows the list before any request; the request only replaces it when it answers. That is budget 5's "no spinner ever covers cached content".

## Files to touch

- **Database:**
  - `supabase/migrations/<new>_my_channels.sql` and `supabase/tests/database/my_channels.test.sql`;
  - `web/src/lib/database.types.ts` (generated).
- **`web/src/features/channels/`:**
  - `api.ts`, `queries.ts` (with the live wiring and the 90-topic choice), `sidebar.ts` (sort, filter, the topics to join), with tests;
  - `components/Sidebar.tsx`, `components/ChannelHeader.tsx`, with tests.
- **Routes:**
  - `web/src/routes/_app.tsx` (the panes);
  - `web/src/routes/_app.channels.tsx` (new);
  - `web/src/routes/_app.c.$channelId.tsx`;
  - `web/src/routes/_app.search.tsx` (accepts `q`).
- **Shared:** `web/src/components/PageHeader.tsx`, `PagePlaceholder.tsx`, the Settings and Admin pages.
- `web/src/lib/realtime.ts` (leave a topic nobody listens to) and its test.
- `web/src/styles/globals.css` (`--sidebar-width`).
- `web/src/lib/i18n/{es,en}.ts`.
- `web/e2e/sidebar.spec.ts`; `web/e2e/build.spec.ts` (the sidebar offline).
- `CLAUDE.md` (the function, the route, the log); `AGENTS.md` (the topic cap).

## Data model changes

- **`my_channels()`:** its columns, as above, written into the functions table. Preview, author and counts are empty until M1, O1 and O2.
- **Live topics:** the app joins at most 90 channel topics.

## Requirements

1. Branch `feat/c2-sidebar` from C1; `CLAUDE.md`.
2. The migration and its pgTAP:
   - my channels only, with my role, and the other person in a direct message;
   - nothing for an invited or removed person;
   - refused for `anon`;
   - archived channels included (the app filters them).

   Then advisors, types, and the plan as a seeded person.
3. The channels feature, the shell's panes, `/channels`, the channel header and its not-found state, the page header, the realtime change.
4. Vitest:
   - sorting by activity;
   - the accent-free filter;
   - the 90 most recent topics;
   - the sidebar's sections, lock, skeleton, empty state, filter and search row;
   - the header's back control;
   - realtime leaving a topic.
5. Playwright:
   - **The Done when:**
     - the seeded channels and the direct message show for Ana, in activity order;
     - exactly one `my_channels` request when the app opens;
     - on the production build, a reload with the network off shows them.
   - **On a phone (360 px):**
     - the list at `/channels`, a channel opens alone, its back control returns to the list;
     - `/` opens the last channel.
   - **From 1280 px:** both panes, the current channel marked.
   - **A private channel:** shows its lock to Caro and is absent for Beto. An address that is not mine shows the not-found message.
   - **Live:** a second browser adds Beto to `direccion`, and Beto's sidebar shows it without a reload.
   - **Layout:** no sideways scroll at 360 and 1280; screenshots in both themes.
6. Budgets: 1 (the sidebar is now first-screen code), 5 and 8 measured; all checks; one pass by hand; docs, box, log, commits.

## Safety notes

- `my_channels()` runs as the caller; no new rights.
- No message content exists yet.
- Local stack only.

## Speed budgets affected

- **Budget 1:** the sidebar joins the first screen (expected about 3 to 5 kB).
- **Budget 5:** a cached channel list paints without waiting.
- **Budget 8:** the sidebar is one request.

All three measured and reported.

## Acceptance criteria

The Done when, and the steps above. The shared checks pass.

## Manual test steps

1. `supabase db reset`; `cd web && npm run dev`.
2. Sign in as Ana at 1280 px: the sidebar shows general, produccion, direccion (with a lock) and Beto under Mensajes directos. The network tab shows one `my_channels` request.
3. Type "PROD" in the search field: produccion only, and the row to search messages.
4. Narrow the window to 360 px: one pane. The back arrow returns to the list.
5. Sign in as Beto in another browser: no direccion. Make the change in Studio, or through C5 later.
6. `npm run build && npm run preview`, open it, reload with the network off: the list is still there.
