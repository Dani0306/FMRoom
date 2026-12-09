# 019 — Direct messages

## Goal

Two people can talk privately:

- start a direct message from a "+" beside "Mensajes directos" in the sidebar, or from a person's name (on a message, or in a channel's member panel);
- it opens the same conversation screen, with the other person in the header;
- it reaches the other person's sidebar live with the first message;
- nobody else can find a trace of it.

## Feature

**M3 — Direct messages.** Done when:

- two people exchange direct messages live;
- a third person's app shows no trace of it;
- starting it twice opens the same conversation;
- a direct message with a removed person stays readable and refuses a new message (from A6).

## Docs read and checked

- **Postgres `INSERT … ON CONFLICT DO NOTHING` under row-level security.** Only the insert policy's `with check` applies to the new row. With `DO UPDATE`, the select and update policies would apply too.
  - A second transaction inserting the same unique key waits for the first to commit, then does nothing. The next statement (read committed) sees the row.
  - I check this with two real sessions, not only in pgTAP. A pgTAP test runs in one transaction.
- **What C1 left for M3:**
  - `dm_key` is unique and names the two people in order.
  - A deferred constraint trigger refuses, at commit, a direct message without exactly those two people.
  - The insert policy on `channels` allows only `public` and `private`. `dm_key` has no insert grant.
  - A direct message cannot be left, renamed or joined.
- **What M1 left:** `private.can_write()` refuses a send into a direct message whose other person is not active. The send path already shows the refusal as "No enviado".

## Code inspected

- **The sidebar** (`Sidebar.tsx`, `sidebar.ts`):
  - direct messages are listed with the person's picture and name;
  - the "Mensajes directos" heading shows only when there is at least one;
  - topics are joined for every non-archived channel or direct message, at most 90.
- **The channel page:**
  - for a direct message the header already shows the person's picture and name, with no member count and no settings;
  - with a removed person the composer is already replaced by "No puedes escribir aquí: … ya no está en FMRoom.";
  - the composer's placeholder reads "Escribe en {name}", which is wrong for a person.
- **`MessageRow`:** the author's name and picture are plain text. It is memoized with stable props (budget 9).
- **The member panel:** a row menu exists only for those who manage the channel.
- **`create-channel.tsx`** is the pattern for a dialog loaded on the first press: write the row into the sidebar's cache, then navigate and focus the heading.
- **The seed:** the Ana–Beto direct message has no message.

## Decisions and assumptions

**`open_dm(p_user_id uuid) returns uuid` runs as the caller.** It works in this order:

1. **Refuses** a caller who is not active (`42501`) and myself (`22023`, hint `self`).
2. **Returns the existing one,** if there is one with that person. A removed person's stays reachable.
3. **Refuses** a person who is not active, when there is none yet (`22023`, hint `not_active`).
4. **Inserts** the channel with `on conflict (dm_key) do nothing`.
   - If nothing was inserted, the other person opened it at the same moment, so it reads and returns theirs.
   - Otherwise it inserts both people.
   - No `RETURNING` (C1: the new row is checked against the read rule before I am a member). It uses `get diagnostics`.

**Starting a direct message goes through policies, not around them.** There are two new insert policies.

- **On `channels`:** an active person inserts a `dm` they create, whose key names them and another active person, in order. The helper `private.dm_partner(key)` reads the key safely: anything malformed, unordered or not naming me gives null.
- **On `channel_members`:** into a `dm` whose key names me, only me or the other person named, while active. The helper `private.dm_partner_in(channel)` is `security definer`, because I cannot read the channel before I am in it.
- **`dm_key` is added to the insert grant.**
- Through the API, each request is its own transaction. A lone `dm` row therefore fails the C1 commit check, so a direct message can only be made by a function that writes all three rows at once.
- C1's refusal test ("a direct message cannot be created as a channel") still holds. Its key `'a:b'` names nobody, and it now fails on the policy instead of the grant. Its description is updated.

**Defaults for a direct message's members.**
- A `before insert` trigger sets `notify` to `all` (the data model says so; the insert grant does not include `notify`).
- The role stays `member`.
- `membership_changed` already goes to both people, and to nobody else.

**The sidebar lists a direct message with no message yet only while it is open.**
- The other person does not see it until the first message arrives: "with their first received message". The `message_created` event fills the row's last message, and it appears.
- If the starter leaves without writing, it goes away. Starting it again finds it in the cache and asks nothing.
- The topic is joined either way, so the first message arrives live.
- The "Mensajes directos" heading now always shows, with its "+".
- Rejected: adding `created_by` to `my_channels()`, which means dropping it and creating it again, for a row nobody wrote in.

**The seed's Ana–Beto direct message gets one invented message.** It stays in their sidebars, as the C2 tests expect. Direct messages are their own group, so the channels' order does not move.

**Starting one in the app (`openDm`, in `channels/mutations.ts`):**
- If my sidebar's cache already has a direct message with that person, it navigates at once, with no request.
- Otherwise it calls `open_dm()`, writes the row into the sidebar's cache, navigates and focuses the heading. The `membership_changed` refetch confirms it.
- A refusal or no connection shows a toast.
- It runs with `networkMode: 'always'`.

**"+" beside "Mensajes directos"** opens "Nuevo mensaje directo".
- A dialog loaded on the first press, like Create.
- A filter over name and username, ignoring accents and capitals.
- Every active person but me, each row one button with their picture, name and @username.
- Pressing a row opens the conversation.

**From a person's name:**
- **On a message,** the author's name and picture (not mine) open a person card. It is a dialog loaded on the first press, with:
  - a picture, name and @username;
  - "Antiguo miembro" for a removed person;
  - one action, "Enviar mensaje".
- For a removed person with no direct message, the card says "Ya no está en FMRoom." and offers nothing.
- The row gets one stable callback, so memoization holds.
- **In the member panel,** every other active person's row menu gets "Enviar mensaje". The menu now shows for everyone; the admin actions are added only for those who manage.

**The header of a direct message** shows the person's @username under the name, and "Antiguo miembro" when removed.

**The composer's placeholder** in a direct message reads "Escribe a {name}".

**Assumption: a direct message with myself is refused** ("exactly two people").

**A direct message never shows in Browse.** `browse_channels()` already returns only public channels.

## What this task teaches

- **Row-level security (2): how to allow a write that spans rows.**
  - A direct message is three rows: the channel and two members. No single policy can say "both people are added".
  - Each policy allows its own row: my key, my two names. A deferred constraint trigger checks the whole at commit, and only a function can write all three in one transaction.
  - Rejected: `open_dm()` as `security definer`. It would be one function that skips every policy, the "fix" AGENTS.md forbids. In Express terms, the check would live in the handler instead of the data.
- **Postgres (1): `ON CONFLICT DO NOTHING` as the answer to two people pressing at once.**
  - The unique `dm_key` makes the database the referee. The second insert waits, finds the first, and returns it.
  - Rejected: "select, then insert if missing". Between the two statements both people would see nothing and insert, and one would get a unique-violation error instead of the conversation. It is the same race as MongoDB's find-then-insert, which an upsert on a unique index solves the same way.

## Files to touch

- `CLAUDE.md`: `open_dm()`'s row in the functions table (runs as the caller; myself refused; a person who is not active refused when none exists; two at once get one). The M3 box and the project log at the end.
- `supabase/migrations/<new>_direct_messages.sql`: the helpers, the two policies, the grant, the `notify` trigger and `open_dm()`.
- `supabase/tests/database/direct_messages.test.sql` (new); `channels.test.sql` (one description).
- `supabase/seed.sql`: one message in the Ana–Beto direct message.
- `web/src/lib/database.types.ts` (regenerated).
- `web/src/features/channels/`:
  - `api-writes.ts`: `openDm`, `OpenDmFailed`, `dmRow`.
  - `mutations.ts`: `useOpenDm`.
  - `sidebar.ts`: the "while open" rule, which takes the current channel.
  - `components/Sidebar.tsx`: the heading always shown, the "+".
  - `components/StartDmDialog.tsx` and `start-dm.tsx`: the lazy dialog.
  - `components/PersonCard.tsx` and `person-card.tsx`: the lazy card.
  - `components/ChannelHeader.tsx`: the @username and the badge.
  - `components/MembersPanel.tsx` and `channel-panel.tsx`: "Enviar mensaje".
- `web/src/features/messages/components/MessageRow.tsx` and `MessageList.tsx`: an `onOpenPerson` callback on the author.
- `web/src/routes/_app.tsx` (the "+" and the dialog) and `routes/_app.c.$channelId.tsx` (the person card, placeholder, header).
- `web/src/lib/i18n/es.ts` and `en.ts`: the new words.
- Tests beside each file:
  - `sidebar.test.ts`, `Sidebar.test.tsx`, `StartDmDialog.test.tsx`, `PersonCard.test.tsx`;
  - `mutations.test.tsx` (the cache hit asks nothing);
  - `Conversation.test.tsx` (the name opens the card);
  - `Members.test.tsx`.
- `web/e2e/direct-messages.spec.ts` (new); `local-stack.ts` (an `openDm` helper); `sidebar.spec.ts` if the seed changes what it reads.
- `AGENTS.md` §11: the lessons.

## Data model changes

- **`open_dm(user_id)`:** behaviour written into its row first (above). Its signature is unchanged.
- **Permissions:**
  - a `dm` insert policy on `channels` and one on `channel_members`;
  - `dm_key` in the `channels` insert grant;
  - two helpers in `private`.
- The "Who can do what" table is unchanged: "Start a direct message with any active person" is what these implement.
- No new table, fixed set or topic.

## Requirements

1. **The migration:**
   - `private.dm_key(a, b)` (immutable);
   - `private.dm_partner(key)` (the other person if the key names me, in order; else null);
   - `private.dm_partner_in(channel)` (`security definer`);
   - the two policies, the grant and the `notify` trigger;
   - `open_dm()` as above.
   - `public` and `anon` revoked on every new function; `execute` granted to `authenticated` where policies or the app need it.
2. **pgTAP** (`direct_messages.test.sql`), with its own people:
   - **Starting and opening again:**
     - open creates one channel of kind `dm` with both people as `member` with `notify = 'all'`;
     - opening again, and opening from the other side, returns the same id;
     - a third pair gets another id.
   - **Refused:**
     - myself;
     - an invited and a removed person when none exists;
     - an invited and a removed caller;
     - `anon` cannot run it.
     - An existing direct message with a removed person is still returned.
   - **Direct writes refused:**
     - a `dm` row whose key does not name me, names me twice, is malformed or is out of order;
     - a `dm` row naming me alone, refused at commit;
     - inserting a third person, myself into others', or the other person a second time.
   - **A third person sees nothing:** channel, members, messages, `my_channels()`, `channel_messages()`, the `channel:<id>` topic.
   - **Events:** `membership_changed` for both people.
   - **Sending:** into it works; with the other person removed it is refused (one test re-checked from M1).
3. **Two real sessions** call `open_dm()` for the same pair at the same moment (one holding its transaction open). Both get the same id, and there are exactly two members.
4. **The sidebar:**
   - the "Mensajes directos" heading always, with a "+" (`dm.start`);
   - a direct message with no message is listed only while it is the open one;
   - the filter field still covers direct messages.
5. **"Nuevo mensaje directo":**
   - lazy;
   - active people but me, sorted by name;
   - the filter;
   - one button per person ("Enviar mensaje a {name}" read aloud);
   - "Nada coincide." when nothing matches;
   - "No hay nadie más en FMRoom." with nobody;
   - focus returns to the "+" on cancel and goes to the conversation's heading on success.
6. **Opening:**
   - a cache hit navigates with no request;
   - otherwise one `open_dm` request, the row written into the cache, navigate, focus the heading;
   - a failure shows a toast (`dm.error.not_active`, `auth.error.network`, `admin.error.unknown`).
7. **The person card:**
   - lazy;
   - opened from the author's name or picture on another person's message;
   - picture, name, @username, "Antiguo miembro";
   - "Enviar mensaje" for an active person or an existing direct message; "Ya no está en FMRoom." otherwise;
   - focus returns to the name that opened it.
8. **The member panel:** "Enviar mensaje" in every other active person's menu.
9. **The header of a direct message:** @username under the name; "Antiguo miembro" for a removed person.
10. **The placeholder** "Escribe a {name}" in a direct message.
11. **Every new word** in `es.ts` and `en.ts`.
12. **Playwright** (`direct-messages.spec.ts`, fresh people):
    - **The Done when:**
      - P1 starts with P2 from "+";
      - P2's sidebar has nothing until P1's first message, then has it, live;
      - they exchange messages both ways within a second;
      - P3's sidebar and cached `my_channels` have no trace, P3's direct requests for the channel, its members and its messages return nothing, and P3's socket is refused the topic.
    - **Starting twice:** from "+" again, from P2's name on a message, and from P2's side, it is the same address. Two calls to `open_dm()` return the same id.
    - **A removed person:**
      - after removal the conversation stays readable with the "ya no está" line;
      - a direct `send_message` is refused;
      - the card offers no new conversation for a removed person with none.
    - An empty direct message leaves the starter's sidebar after they go elsewhere.
    - The dialog and the card fit at 360 and 1280 in both themes.

## Safety notes

- No cloud, no cost, no real email.
- Test people are invented and made through the local invitation path. Nothing logs a message body.
- The new helpers live in `private`. `open_dm()` runs as the caller, and no policy is widened beyond its own rows.

## Speed budgets affected

- **1 (first screen):**
  - the "+" and a few words in the Spanish dictionary;
  - the name button on each message.
  - The dialog, the card and the mutation are lazy. Measured with `npm run size`.
- **8 (requests):** opening a direct message seen before makes no request beyond its newest page, and starting a known one makes none at all. Checked in Playwright.
- **9 (scrolling):** the row keeps stable props: one callback for every row. Budget 9's test in `messages.build.spec.ts` runs again.

## Acceptance criteria

- M3's Done when, as listed under Feature.
- It works at 360 and 1280; every new string is in both dictionaries.
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass.
- `supabase db reset` rebuilds from zero, and `supabase test db` passes.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build`, `npm run e2e`.
- One direct request with an ordinary person's token outside the app: a third person reads nothing of the direct message.
- The two-session race in requirement 3.
- One pass by hand in two browsers, then `supabase db reset`.

## Manual test steps

1. `supabase db reset`, then `cd web && npm run dev`.
2. Sign in as Ana in one browser and Caro in another. Neither has a direct message with the other.
3. Ana: the "+" beside "Mensajes directos", type "car", press Caro. The conversation opens with Caro's picture, name and @caro in the header, and "Escribe a Caro" in the field. Caro's sidebar does not change.
4. Ana sends "hola". Caro's sidebar shows Ana under Mensajes directos at once. Caro opens it and replies, and Ana sees it within a second.
5. Caro, in `general`: press Ana's name on one of her messages, then "Enviar mensaje". It is the same conversation, with the same address.
6. Sign in as Beto in a third browser: no trace of the Ana–Caro conversation. His own one with Ana is still there.
7. Ana, in the "+" dialog: start one with Beto. It opens the seeded conversation, with no new one.
