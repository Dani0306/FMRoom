# 014 — Create a channel

## Goal

Anyone active creates a public or private channel from the sidebar. The creator becomes its admin and lands in it. A public name already taken is refused before sending, and nothing in the form reveals a private channel's name.

## Feature

**C3 — Create a channel.** Done when: "a new public channel and a new private one each appear in the creator's sidebar, the private one is absent from a second person's app, and the public one is in their Browse."

Browse is built in C4. Here "in their Browse" is checked with the query Browse will run: the second person's own request returns the public channel and not the private one. C4's own Done when checks the screen.

## Docs read and checked

Nothing new from outside: this builds on C1's tables and policies and C2's sidebar. Checked in the code:

- **`Dialog`, `Field`, `Input`, `Textarea`, `RadioGroup`, `Button`:** their props. `RadioGroup` options have no description line.
- **`lib/use-username-check.ts`:** the pattern for "checked as typed".
- **The admin page (A6):** loading Base UI's dialog lazily keeps it out of the first screen.

## Code inspected

- **`channels` insert policy (C1):** anyone active, public or private, created by themselves. A trigger makes them admin, and `membership_changed` is sent. Ids are made by the browser and inserted without `RETURNING`.
- **The unique index `channels_name_unique`** is on `lower(name)` for every non-`dm` channel, private ones included.
- **The sidebar (C2)** has no create control yet. `my_channels()` and its cache.

## Decisions and assumptions

**Name rule (your answer, 2026-12-09): names are unique among public channels only.**

- C1's index is replaced by one on `lower(name) where kind = 'public'`.
- Private channels may repeat a name, including a public channel's. So neither the form, nor an insert, nor a rename reveals that a private channel with some name exists.
- Making a private channel public (C5) is refused if a public channel has that name (the index answers `23505`).
- Archived public channels keep their name.

**`channel_name_available(name)`**, a new database function.

- It runs as the caller.
- It answers whether a trimmed name of 1 to 50 characters is free among public channels, archived ones included.
- Public channels are readable by everyone active, so it reveals nothing. An invited or removed person gets `false`, because they read no channels. `anon` cannot call it.

**The control.**

- A "+" button beside the "Canales" heading in the sidebar ("Crear canal"), at 44 px.
- On a phone it is in the list (`/channels`).
- With no channels at all, the empty state keeps its one action ("Explorar canales"), and "+" is still at the heading.

**The dialog** (loaded only when opened; Base UI's dialog would otherwise join the first screen):

- **Fields:**
  - **Nombre** (required, up to 50, trimmed);
  - **Tema** (optional, up to 250, on two lines);
  - **Público or Privado**, Público chosen at the start. A hint under the choice says what it means:
    - Público: "Cualquiera en FMR puede verlo y unirse."
    - Privado: "Solo lo ven las personas que agregues."
- **Checked as typed** (the pattern of the username, through a shared hook in `lib/`):
  - empty;
  - too long;
  - for a public channel, "Ese nombre ya existe." once the database answers.
  - Switching to Privado clears a "taken".
- **Buttons:** "Cancelar" and "Crear canal". "Crear canal" waits while a public name is being checked.
- **On success:**
  - the channel is written into the sidebar's cache at once, with me as admin, then the app opens it (`/c/<id>`) and the dialog closes;
  - the `membership_changed` event and the next refetch confirm it.
- **Errors:**
  - a public name taken in the meantime (`23505`) is marked on the field;
  - a rule broken (`23514`) is shown;
  - no connection: "No hay conexión.";
  - the text typed stays.
- **Focus:**
  - it starts in Nombre;
  - Cancel returns it to "+";
  - after creating, it is on the new channel's heading.

**The id is made in the browser** (`crypto.randomUUID()`), and the row is inserted without `RETURNING` (C1).

**Shared hook.** The "ask after a pause, keep the answer with the value it is about" logic moves from `use-username-check.ts` into `lib/use-availability.ts`, used by both. The username tests still pass.

## What this task teaches

- **A unique index can leak what row-level security hides.** Row-level security stops someone reading a private channel. A unique index over all channels still answers "that name is taken", so anyone can probe for names.
  - Making the index partial (`where kind = 'public'`) keeps uniqueness where people can see it and drops it where they cannot.
  - The rejected alternative was a `security definer` check over all channels: it is the same leak with a nicer message.
  - In MongoDB a unique index behaves the same way. The lesson is that constraints are part of the security surface, not only policies.
- **Optimistic writes into a query cache.**
  - After the insert, the new channel is put into `my_channels`' cached list with `setQueryData`, so the sidebar shows it in the same frame the app navigates.
  - The live event's refetch then replaces it with the server's row.
  - We do not wait for the refetch, and we do not paint before the insert succeeds. Before the server answers there is nothing to roll back, but a refused create would have to be taken back out of the cache.

## Files to touch

- **`CLAUDE.md`:** the `channels.name` rule, the functions table (`channel_name_available`), the box and the log.
- **Database:** `supabase/migrations/<new>_channel_names.sql`; `supabase/tests/database/channels.test.sql` (duplicate names by kind, switching to public with a taken name, the function).
- **`web/src/lib/`:**
  - `use-availability.ts` (new; the debounced check), `use-username-check.ts` (uses it);
  - `i18n/{es,en}.ts`;
  - `database.types.ts` (generated).
- **`web/src/features/channels/`:**
  - `api.ts` (`isChannelNameAvailable`), `api-writes.ts` (`createChannel`), `mutations.ts` (`useCreateChannel`, writing the cache);
  - `components/CreateChannelDialog.tsx` and its test;
  - `components/Sidebar.tsx` ("+").
- **`web/src/routes/_app.tsx`:** the dialog's state; it loads lazily.
- **`web/e2e/create-channel.spec.ts`.**
- **`AGENTS.md`:** the index lesson.

## Data model changes

- **`channels.name`:** unique without regard to case among public channels (archived included); private names may repeat.
- **New function:** `channel_name_available(name)`, run as the caller.

## Requirements

1. Branch `feat/c3-create-channel` from C2; `CLAUDE.md`.
2. Migration: drop `channels_name_unique`, create the partial index, add the function; `supabase db reset`.
3. pgTAP:
   - a public duplicate (any case) is refused;
   - two private channels with one name, and a private one named like a public one, are allowed;
   - switching such a private channel to public is refused;
   - the function answers for free and taken names, too-long and empty names, and an invited person; `anon` cannot call it.

   Then advisors and types.
4. The hook refactor (username tests unchanged), the API, the mutation, the dialog, the "+" control.
5. Vitest:
   - the dialog: Público at the start, the hint per choice, a taken public name blocks the send and Privado clears it, the trimmed values sent, a server-side "taken", no connection, Cancel;
   - the availability hook;
   - the cache write.
6. Playwright:
   - **The Done when:** Ana creates a public and a private channel from the sidebar, each opening her into it and appearing in her sidebar. Beto's app shows neither in his sidebar. His own request for public channels returns the public one, not the private one.
   - Typing an existing public name says it is taken, and nothing is sent. Choosing Privado with the same name creates it.
   - At 360 px the "+" is in the list and the dialog fits.
   - Screenshots of the dialog in both themes.
7. Budget 1: unchanged, apart from the "+" (the dialog is lazy). All checks; one pass by hand; docs, box, log, commits.

## Safety notes

- Invented names.
- The function opens nothing new: public channels are already readable by everyone active.
- Local stack only.

## Speed budgets affected

- **Budget 1:** only the "+" button in the sidebar. The dialog is a lazy chunk. Measured.
- **Budget 6's spirit:** the new channel is on screen in the frame after the server's answer, not after a refetch.

## Acceptance criteria

The Done when as above (the Browse half through the query Browse will use). Duplicate public names refused before sending. The shared checks pass.

## Manual test steps

1. `supabase db reset`; `cd web && npm run dev`; sign in as Ana.
2. "+" beside Canales → type "General": "Ese nombre ya existe." Choose Privado: the message goes. Back to Público.
3. Name "Lanzamientos", topic "Fechas y portadas", Público → Crear canal: you are in it, and it is in the sidebar.
4. "+" → "Contratos", Privado → Crear canal: in it, with a lock.
5. Sign in as Beto in another browser: neither is in his sidebar. (C4 will show Lanzamientos in his Browse.)
