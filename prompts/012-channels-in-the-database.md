# 012 — Channels in the database

## Goal

Channels and their members exist in Postgres, with every channel rule of "Who can do what" enforced by row-level security and triggers, proved row by row in pgTAP, before any channel screen is built.

## Feature

**C1 — Channels in the database.** Done when: "pgTAP proves the table row by row, including that a non-member cannot see a private channel exists and that a company admin can manage a private channel's members."

## Docs read and checked

- **Supabase changelog and Realtime authorization** (read on 2026-12-09 for A5 and A6; nothing new since):
  - policies on `realtime.messages` answer for the topic being joined (`realtime.topic()`);
  - `realtime.send()` turns any failure into a warning, so senders run as their owner.
- **`supabase-postgres-best-practices`** (loaded earlier this session):
  - index the columns policies and joins use;
  - wrap `auth.uid()` in a `select`;
  - helpers that read the protected table are `security definer` in a schema the API does not expose.
- **Postgres** (from knowledge, verified in tests):
  - `INSERT … RETURNING` must pass the table's `select` policy for the new row;
  - row-level `AFTER` triggers run at the end of the statement;
  - deferred constraint triggers run at commit.

## Code inspected

- `private.is_active()` and `private.is_admin()` (A1).
- The `directory` and `user:<id>` topics and their policies (A5, A6).
- `remove_person()`, which A6 left for C1 to extend with channel memberships.
- The seed's three people (Ana admin, Beto, Caro).
- No channel tables exist.

## Decisions and assumptions

**Fixed sets.** `channel_kind` (`public`, `private`, `dm`), `channel_role` (`admin`, `member`), `notify_level` (`all`, `mentions`, `none`).

**`channels`.**

- `name`: required for public and private, empty for `dm`; 1 to 50 characters with no spaces at either end; unique without regard to case among non-`dm` channels. Archived names stay taken.
- `topic`: up to 250 characters (*assumption*: the spec sets no limit).
- `dm_key`: the two ids in order, joined by `:`; unique; present exactly for `dm`.
- `created_by` defaults to the caller and becomes empty if that profile is ever deleted.
- `archived_at` is set by the database's clock whatever the browser sends.
- `last_message_at` is kept by M1's trigger.

**The channel id is made by the browser**, as message ids are (`grant insert (id, kind, name, topic)`). Creating a private channel with `INSERT … RETURNING` would be checked against the `select` policy before the creator's membership exists (it is added by an `AFTER` trigger). C3 inserts with its own id and no `RETURNING`, then reads the channel.

**`channel_members`.**

- Primary key `(channel_id, user_id)`, and an index on `user_id` (for "my channels").
- `role` (default `member`), `notify` (default `mentions`; O3 and M3 set `all` for direct messages), `last_read_at`, `joined_at`.
- Membership is not kept for removed people's channels: `remove_person()` deletes them. Their direct messages stay, so a direct message keeps its two people.

**Helpers in `private`**, `security definer`, fixed `search_path`, called by the policies:

- `is_member(channel)`;
- `is_channel_admin(channel)`: a channel admin, or a company admin for a public or private channel; never in a `dm`;
- `can_see_channel(channel)`: public, or a member, or a company admin and private;
- `channel_kind(channel)` and `is_archived(channel)`, so a policy on `channel_members` never reads `channels` through its own policy;
- `is_active_person(user)`.

**Policies.** Each requires `private.is_active()`; `anon` gets nothing.

- **`channels` select:** public, or I am a member, or (private and I am a company admin). A `dm` only for its two people. This is the row "see that a private channel exists".
- **`channels` insert:** public or private (a `dm` only through `open_dm()`, M3), `created_by` is me, not archived. A trigger then adds me as its admin.
- **`channels` update** (column grant: `name`, `topic`, `kind`, `archived_at`): channel admins and company admins, never a `dm`, and `kind` never becomes `dm`. This is "rename, change the topic, switch public and private, archive".
- **`channel_members` select:** whoever can see the channel. So anyone active sees the members of a public channel (Browse's member count), and the members and company admins see a private one's.
- **`channel_members` insert** (grant: `channel_id`, `user_id`; `role` is never sent):
  - the channel is not a `dm` and not archived, and the person added is active;
  - **and** one of three cases:
    - I join a public channel myself;
    - I am a member adding someone to a public channel;
    - I am its admin or a company admin, for public or private.

  This covers "join", "add a person to a public channel" and "add a person to a private channel".
- **`channel_members` update** (grant: `role`, `notify`):
  - my own row (for `notify`, O3), or a channel admin or company admin for others' rows (for `role`), never `role` in a `dm`.
  - A trigger refuses a `role` change by anyone but an admin of the channel, and a `notify` change by anyone but the person, when the change comes through the API.
- **`channel_members` delete:** never in a `dm`. Myself (leave), or a channel admin or company admin (remove a person).

**Database rules (triggers).**

- **A channel always has an admin.**
  - Removing or demoting the last admin is refused (`P0001`, hint `last_channel_admin`), so "the last admin cannot leave".
  - The check waits on a per-channel lock, so two admins leaving at the same moment cannot both succeed.
  - When someone joins a channel that has no admin (for example after its last admin's removal from FMRoom left it empty), they become its admin.
- **A `dm` has exactly two members.** A constraint trigger checks this at commit, whenever a `dm` or its membership changes. `open_dm()` (M3) will insert the channel and both people in one transaction. No policy lets anyone add, remove or rename in a `dm`.
- **The creator becomes admin** (after insert on `channels`, not for a `dm`).
- **`archived_at`** takes the database's clock.

**Removal from FMRoom** (extends A6's `remove_person()`, same signature and grants). For each channel the person was the last admin of, the member who joined first becomes admin; then their non-`dm` memberships are deleted. A channel left with no members keeps no admin. Company admins can still manage it, and whoever joins next becomes its admin.

**Live events, sent by triggers through a function in `private`:**

- `membership_changed` on `user:<id>` when that person is added, removed or changes role. The payload is the channel id. The policy already exists (A6).
- `channel_changed` on `channel:<id>` when the channel is renamed, its topic, kind or archive state changes, or its members change. The payload is the channel id; the app refetches.
- **The receive policy for `channel:<id>`** is brought forward from M1: an active member of that channel. Company admins only as members, as with messages. The topic's id is read safely: a malformed one opens nothing.
- A person removed from a channel by someone else gets `membership_changed`, and the honest app leaves the topic. A tampered one keeps hearing it until its token expires, at most 5 minutes: the same bound as A6.

**The seed** gets channels for C2 and later. All names are invented.

- `general`: public; Ana (admin), Beto, Caro.
- `produccion`: public, topic "Mezclas y masters"; Beto (admin), Ana.
- `direccion`: private; Ana (admin), Caro.
- A direct message between Ana and Beto.

## What this task teaches

- **Policies that ask about the same table loop**, so the membership question lives in `private` helpers. A policy on `channel_members` that checks "is the caller a member of this channel" by querying `channel_members` would run itself again. A `security definer` function reads the table as its owner, once.
  - In MongoDB you would check membership in the route handler before the query. Here the check is part of the query, so no code path can forget it.
- **Rules that span rows need triggers, not `check` constraints.**
  - A `check` sees one row. "At least one admin" and "exactly two members" are about a group of rows.
  - The first is checked after each change, under a per-channel lock.
  - The second is a deferred constraint trigger, checked at commit, because a direct message and its two members are inserted in three statements.
- **Column grants plus a guard trigger.** Row-level security decides which rows; it cannot say "a member may change `notify` on their row but not `role`". Grants decide which columns at all; the trigger decides who may change which column.
- **`INSERT … RETURNING` and row-level security.** The returned row must pass the `select` policy at once, before the `AFTER` trigger has made the creator a member. Letting the browser make the id, and reading afterwards, avoids it, rather than loosening the `select` policy to "the creator can always see it". That loosening would let someone who left a private channel still see it exists.

## Files to touch

- **`CLAUDE.md`:**
  - the data model: the three fixed sets' type names, the topic limit, the browser-made channel id, the `channel_changed` event, the `channel:` receive rule (moved from M1), the rule about a channel without admin, a removed person's direct messages kept;
  - C1's box and log.
- `supabase/migrations/<new>_channels.sql`.
- `supabase/tests/database/channels.test.sql`, and `company_admin.test.sql` (removal now also handles channels).
- `supabase/seed.sql`.
- `web/src/lib/database.types.ts` (generated).
- `AGENTS.md` (lessons).

## Data model changes

Made in `CLAUDE.md` first:

- **Types:** `channel_kind`, `channel_role`, `notify_level`.
- **Limits:** a channel topic is up to 250 characters; a channel id is made by the browser.
- **Rules:** a channel that has no admin gives the role to the next person who joins. `remove_person()` deletes non-`dm` memberships, promoting the earliest member where needed. Direct messages keep their two people, the removed one included.
- **Topics:** `channel:<id>` gains `channel_changed` (the channel's id), received by its active members. `user:<id>` `membership_changed` is now sent.

## Requirements

1. Branch `feat/c1-channels-db` from A6; update `CLAUDE.md`.
2. The migration (`supabase migration new channels < /dev/null`): the types, tables, indexes, grants, helpers, policies, triggers, the extended `remove_person()`, the `channel:` topic policy.
3. The seed's channels; `supabase db reset`.
4. pgTAP, `channels.test.sql`, for each kind of person (company admin not a member, channel admin, member, active non-member, invited, removed, `anon`) and each channel row of the table:
   - **Create:** anyone active creates public and private channels and becomes admin; a `dm` cannot be created this way; a duplicate name (any case) is refused; name and topic limits.
   - **See:** public visible to everyone active, with its members; private visible to its members and company admins only, its members likewise; a non-member sees neither the private channel nor its members; a `dm` is visible only to its two.
   - **Join:** a public channel joined by anyone active; private and archived refused; joining as admin refused (`role` cannot be sent).
   - **Add:**
     - public, by a member: yes;
     - private, by a member: no;
     - private, by a channel admin: yes;
     - private, by a company admin who is not a member: yes;
     - an invited or removed person cannot be added.
   - **Remove and change roles:** a channel admin and a company admin can; a member cannot; nobody changes their own role.
   - **Rename, topic, switch kind, archive:** admins yes (the archive time taken from the database); members no; nobody turns a channel into a `dm`.
   - **Leave:** a member leaves; the last admin cannot; with a second admin they can.
   - **`dm`:** cannot be renamed, joined, left or have people added; exactly two members at commit.
   - **Without an admin:** someone joining a channel with no admin becomes admin.
   - **`notify`:** I change mine; nobody changes another's.
   - **Removal from FMRoom:** the earliest member becomes admin; non-`dm` memberships gone; the `dm` kept.
   - **Events:** `membership_changed` to the person and `channel_changed` to the channel, on each change.
   - **Topic policy:** a member receives `channel:<id>`; a non-member, a company admin who is not a member, a removed person and a malformed id receive nothing.
   - **`INSERT … RETURNING`** of a private channel: recorded either way, and the reason for the browser-made id.
5. `supabase db advisors` clean; `npm run types`; typecheck.
6. A direct request with a seeded person's real token: a member's rename refused, an admin's accepted, a non-member's read of `direccion` empty.
7. All checks (the app is unchanged, but the shared checks run); docs, box, log, commits.

## Safety notes

- Local stack only.
- Invented names in the seed and tests.
- No policy opens anything to `anon`.
- The helpers are in `private` with `PUBLIC` revoked.

## Speed budgets affected

None directly. The `user_id` index and the primary key back every membership check, so C2's `my_channels()` and M2's message page can use them. `explain` for a member reading `channels` is recorded.

## Acceptance criteria

The Done when, by the pgTAP file, with a refusal test for every allowed action. The shared checks pass.

## Manual test steps

1. `supabase db reset`.
2. Studio (`http://127.0.0.1:54323`): Table Editor → `channels` shows `general`, `produccion`, `direccion` and one `dm`; `channel_members` shows who is where.
3. `supabase test db`: every file passes.
