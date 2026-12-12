# 041 — Protected founders: the first admin and each channel's creator

## Goal

- **The first company admin** can never be made member again or removed from FMRoom, by anyone.
- **A channel's creator** can never be made member of that channel, or removed from it, by another admin. They can still leave on their own.

## Feature

New feature **A8 — Protected founders** (owner's request, 2026-12-11).

**Done when:**
- On `/admin`, the first admin's row offers neither "Hacer miembro" nor "Eliminar", and shows "Principal". A direct request to demote or remove them is refused, whoever sends it.
- In a channel's member panel, the creator's row offers neither "Hacer miembro" nor "Sacar del canal" to anyone, and shows "Creador". A direct request for either is refused, a company admin's included.
- The creator can still leave the channel.

## Owner's answers (2026-12-11)

- **First admin:** no demotion and no removal. Other admins may still reset their password or rename them, as for anyone.
- **Channel creator:** nobody demotes or removes them while they are in the channel. They may leave on their own, and once they leave the protection ends.

## Docs read

- No new Supabase surface: a column, triggers and PostgREST's embedding through a foreign key (`channels(created_by)` from `channel_members`).

## Code inspected

- **`20261209054911_company_admin.sql`:** `keep_an_admin()` (the last active admin, enforced by a trigger whoever makes the change), `set_company_role()` and `remove_person()`.
- **`remove-member/index.ts`:** it calls `remove_person()` first and stops before the ban on an error.
- **`update-member`:** reset and rename stay allowed.
- **`20261209061735_channels.sql` and `…_unread.sql`:** `guard_member_change()` (only for API requests), the delete policy "People leave; admins remove", `keep_a_channel_admin()`, and `remove_person()`'s `fmroom.removing_person` setting.
- **Web:**
  - `features/members` (`getPeople`, `people.ts` actions, `PeopleList`).
  - `features/channels` (`getChannelMembers`, `MembersPanel`'s row menu).

## Decisions and assumptions

1. **The first admin is marked by a new column, `profiles.founder`** (boolean, default false). A partial unique index allows at most one founder.
   - The migration marks the earliest active admin by `created_at`. In the cloud that is the owner's account, made by hand in P1. Locally the seed marks Ana.
   - The README's "first admin" step sets it too, for a fresh project.
   - It is readable like every other profile column (the table's select grant), so `/admin` can show it. No grant lets anyone write it.
2. **One trigger protects the founder, whoever writes:** `private.keep_founder()` runs before an update of `role`, `status` or `founder`.
   - It refuses a role other than `admin`, the status `removed`, and unsetting `founder` (`42501`, hint `founder`).
   - A reset (`invited`) is allowed, as the owner chose.
   - So `set_company_role()`, `remove_person()` (called by `remove-member`) and the owner's own SQL are all refused.
   - `remove-member` answers 409 `founder`, and the app explains why.
3. **A channel's creator is `channels.created_by`.** Protection applies while they are a member of a public or private channel; a direct message has no roles.
   - `guard_member_change()` refuses, for API requests, a role change away from `admin` for the creator.
   - A new before-delete trigger `private.keep_channel_creator()` refuses removing the creator's membership by anyone but themselves.
   - `remove_person()` (with `fmroom.removing_person` set) may still take a creator who is removed from FMRoom out of their channels, as A6 requires. The founder is never removed, so this covers only other creators.
4. **Leaving is the creator's own choice:** deleting their own row is allowed. If they come back later, they are protected from removal again (`created_by` is unchanged), but join as a plain member, since roles are not restored.
5. **The member panel learns who the creator is in its one request:** `select('user_id, role, joined_at, channels(created_by)')`. Each row carries its channel's creator, so no second request is needed.
6. **On screen:** `/admin` shows a "Principal" badge on the founder's row and leaves out "Hacer miembro" and "Eliminar". The member panel shows "Creador" beside the creator's role and leaves out "Hacer miembro" and "Sacar del canal".

## What this task teaches

- **Row-level security, why a trigger and not a policy.** "Never demote the founder" must hold for every path: the API, `security definer` functions, and the secret key. Policies apply only to the API's roles, while a `before update` trigger runs for every writer. That is how A6's "one active admin" rule already works. A check inside `set_company_role()` alone would leave `remove_person()` and hand-written SQL open.
- **Postgres, a partial unique index as "at most one".** `create unique index … on profiles (founder) where founder` lets any number of rows be `false` and only one be `true`. In MongoDB this needs a partial index too, but the rejected alternative, a separate "settings" row naming the founder, would need a foreign key and a join on every read.

## Files to touch

- `CLAUDE.md`, changed first: the `profiles` row (`founder`), who can do what, A8.
- `supabase/migrations/<new>_protected_founders.sql`:
  - The column, its index, and the founder marked.
  - `private.keep_founder()` and its trigger.
  - `guard_member_change()` replaced, and `private.keep_channel_creator()` with its trigger.
- `supabase/seed.sql`: Ana is the founder.
- `supabase/tests/database/founders.test.sql`: new.
- `supabase/functions/remove-member/index.ts`: 409 `founder`.
- `README.md`: the first-admin step sets `founder`.
- `web/src/lib/database.types.ts`: regenerated.
- `web/src/features/members/`: `api.ts` (`founder` in people), `people.ts` (no demote or remove for the founder), `components/PeopleList.tsx` (the badge), the 409 message.
- `web/src/features/channels/`: `api.ts` (creator in the members query), `components/MembersPanel.tsx` (the badge and the menu).
- `web/src/lib/i18n/es.ts`, `en.ts`.
- `web/e2e/founders.spec.ts`: new.
- `AGENTS.md`: lessons.

## Data model changes

- **`profiles.founder`:** boolean, not null, default false. At most one row is true. Nobody writes it through the API.
- **Triggers:** `profiles_keep_founder` (before update of `role`, `status`, `founder`) and `channel_members_keep_creator` (before delete).
- **"Who can do what":** a line saying the first company admin is never made member or removed, and a channel's creator is never made member or removed there by others.

## Requirements

1. Update `CLAUDE.md`.
2. Write the migration. Mark the earliest active admin, if there is one (the cloud has its owner).
3. Mark Ana as the founder in `seed.sql`.
4. Add pgTAP tests:
   - The founder is refused demotion through `set_company_role()`, by the owner's SQL, and by `remove_person()`. A reset is allowed, and so is a second admin's demotion.
   - At most one founder.
   - The creator's demotion and removal are refused for the channel's other admin and for a company admin who is a member. The creator may leave.
   - `remove_person()` of a creator who is not the founder still empties their memberships.
   - A direct message is unaffected.
5. Run `supabase db reset`, `supabase test db`, `supabase db advisors`, `deno check` and `npm run types`.
6. The app changes listed above, in both languages.
7. Write `e2e/founders.spec.ts`:
   - Ana's row on another admin's `/admin`: no demote or remove, the badge shown, and direct requests (set role, remove-member) refused.
   - A channel's creator in another admin's panel: no demote or remove, the badge shown, and direct requests refused. The creator leaves.
   - The panel at 360 and 1280 px.
8. Run the shared checks and a full `npm run e2e`.
9. Tick A8, write the log line and the lessons.

## Safety notes

- Local only. In the cloud, the migration marks the earliest active admin: check that it is the owner's account before pushing (`select username from profiles where role = 'admin' order by created_at limit 1`, read by the owner).
- `remove-member` must be deployed again.

## Speed budgets affected

- **Budget 1:** two words and a condition, about +0.1 kB.
- **Budget 8:** the member panel is still one request.

## Acceptance criteria

- A8's Done when, plus the shared checks.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`, `deno check supabase/functions/remove-member/index.ts`.
- From `web/`: typecheck, lint, `npm test`, `npm run size`, `npm run e2e`.

## Manual test steps

1. Run `supabase db reset`, then `npm run dev`. Sign in as `ana`, make Beto admin on `/admin`, then sign in as `beto`.
2. On Beto's `/admin`, Ana's row says "Principal" and has neither "Hacer miembro" nor "Eliminar".
3. Beto creates a channel and adds Ana and Caro. Ana opens its panel: Beto's row says "Creador" and has neither "Hacer miembro" nor "Sacar".
4. Beto can still leave, once he has made someone else admin.
