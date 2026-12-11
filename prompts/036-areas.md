# 036 — Areas

## Goal

A company admin keeps a list of FMR's areas (Marketing, Artistas…) and puts each person in one or more of them. A person's areas show beside their name on every message, on their card, and in Settings, so people know who does what.

## Feature

New, asked for by the owner on 2026-12-11; not in the feature list. Added to `CLAUDE.md` as a line under Accounts (A7) with its own Done when, and to the data model first.

**Done when:** an admin creates, renames and deletes an area on `/admin`, gives a person two areas, and a second browser shows them beside that person's name on their messages and on their card without a reload; a member cannot create an area or change anyone's areas, by the app or by a direct request; `supabase db reset` and `supabase test db` pass.

## Docs read

- Supabase: PostgREST resource embedding (`select('…, profile_areas(area_id)')`) for the directory in one request; `realtime.send()` from a trigger, as `profile_changed` already does.

## Code inspected

- `features/members/api.ts`: `getDirectory()` reads `profiles` (`DIRECTORY_COLUMNS`) in one request; `queries.ts` patches it on `profile_changed` from the `directory` topic.
- `MessageRow.tsx`: `Author` is built once per directory change and memoized; the name, then "Antiguo miembro", then the time.
- `/admin` (A6, 032): the people list with a menu per person, "Crear persona".
- `PersonCard.tsx`, `routes/_app.settings.tsx`: the profile as others and I see it.
- The last migration, `20261211031908_accounts_without_email.sql`.

## Decisions and assumptions

- The owner's answers: the admin manages the list; a person can have several areas; the starting list is theirs, spelled out: Marketing, Artistas, Producción, Dirección, Desarrollo, Manejo, Administración, Gerencia, Colaborador, Modelo, Diseño (typos fixed, capitals and accents added; the admin can rename any).
- Area names are data written by an admin, shown as written in both languages (like a channel's name), not dictionary words.
- Two tables: `areas` (`id`, `name` 1–40 characters with no spaces at either end, unique without regard to case, `created_at`) and `profile_areas` (`profile_id`, `area_id`, both keys; deleted with the person's profile or the area). Every active person reads both; only an active company admin inserts, renames or deletes (`private.is_admin()`); nobody else writes. `anon` nothing.
- The directory brings each person's area ids in the same request (embedding `profile_areas(area_id)`), and the list of areas is one more small request when the shell starts, cached and persisted like the directory. Budget 8 counts the sidebar (`my_channels()`) and the open channel; the directory and areas are the shell's own reads, as today.
- Live: any change to either table sends `areas_changed` (no payload) on `directory`, from a statement-level trigger through a `private` function; the app refetches the directory and the areas. The data model's topic table says so.
- The starting areas are inserted by the migration, so the cloud gets them too when you push it.
- Where they show:
  - A message: muted, after the name and before the time, joined by " · ", one line, cut with "…" when it does not fit (a phone gets the name first, always whole up to the row).
  - The person card: the areas as small badges under the @username.
  - Settings → Perfil: "Áreas" with mine, read only ("Solo un administrador las cambia").
  - The members panel and `/admin`: under the name, muted.
- `/admin` gains a section "Áreas" (the list, "Nueva área", rename and delete in each row's menu, delete asks once and says how many people have it), and each person's menu gains "Cambiar áreas" (a dialog with a checkbox per area). "Crear persona" gets the same checkboxes; the areas are written right after `create-member` answers, by the admin's own requests (the Edge Function does not change).
- A removed person keeps their areas (their old messages still say who they were).

## What this task teaches

Postgres and row-level security (gap list 1 and 2): a join table with a two-column primary key instead of an array column, because a foreign key and `on delete cascade` keep it honest when an area is deleted (an array of ids in `profiles` would keep dead ids, the way an array of ObjectIds in a MongoDB document does). And PostgREST's embedding: the directory's areas come in the same request through the foreign key, so no waterfall.

## Files to touch

- `CLAUDE.md`: the data model (two tables, the topic event, a row in "Who can do what", the limit), A7 in the feature list, the log.
- `supabase/migrations/<new>_areas.sql`: tables, grants, policies, the trigger, the starting list.
- `supabase/tests/areas.test.sql`: pgTAP.
- `web/src/lib/database.types.ts`: regenerated.
- `web/src/features/members/`: `api.ts` (directory with area ids, `getAreas()`), `api-writes.ts` and `mutations.ts` (area and assignment writes), `queries.ts` (`useAreas()`, `areas_changed`), components for the admin section and the dialog.
- `web/src/routes/_app.admin.tsx`, `_app.settings.tsx`; `features/channels/person-card.tsx`, `PersonCard.tsx`, `MembersPanel.tsx`; `features/messages/components/MessageRow.tsx` (and where `Author` is built).
- `web/src/lib/i18n/es.ts`, `en.ts`.
- `web/e2e/areas.spec.ts`.

## Data model changes

`areas`, `profile_areas`; `areas_changed` on `directory`; "Create, rename and delete areas, set a person's areas: company admin only; see them: every active person". Written in `CLAUDE.md` first.

## Requirements

1. An admin creates, renames and deletes areas; a taken name (any capitals) is refused with a message.
2. An admin sets a person's areas from their menu and when creating them.
3. Areas show on messages, the person card, Settings, the members panel and `/admin`, in both themes, at 360 and 1280.
4. A change reaches every open app live.
5. Nobody but an active company admin writes either table (pgTAP and a direct request).

## Safety notes

The migration runs locally only. Pushing it to the cloud is yours (it adds two tables and the eleven areas); I will not run it.

## Speed budgets affected

Budget 1: the area words in the Spanish dictionary and the name line; the admin parts are lazy. Budget 7: the areas line is part of the name row, so nothing moves. Budget 9: rows stay memoized (areas resolved once per directory change). Measured with `npm run size` and the budgets project.

## Acceptance criteria

The Done when above, plus the shared checks.

## Checks to run

`supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`, typecheck, lint, `npm test`, `npm run size`, `npm run e2e` twice, a direct request as Beto, screenshots at 360 and 1280 in both themes.

## Manual test steps

1. `supabase db reset`, `supabase start`, `cd web && npm run dev`.
2. Sign in as `ana` / `fmroom-local`, open `/admin`: the eleven areas are listed. Add "Eventos", rename it "Eventos y shows", delete it.
3. On Beto's row, "Cambiar áreas": tick Marketing and Diseño, save.
4. In a second browser sign in as `caro`: in `general`, Beto's messages read "Beto · Marketing · Diseño"; press his name: the card shows both.
5. As Beto, Settings shows his two areas, with no way to change them.
