# 044 — @all and @todos: mention everyone in a conversation

## Goal

Writing `@all` or `@todos` in a message mentions every active member of the conversation except its author, as if each had been named:
- Their mention count rises.
- Members at "Solo menciones" or "Todos los mensajes" get a push.
- The word is drawn as a chip, highlighted for everyone it reached.

The two words are reserved, so no one can have either as a username.

## Feature

New feature **O9 — Mention everyone** (owner's request, 2026-12-13). It takes `@channel` off Later.

**Done when:**
- In two browsers, `@todos` written by one person raises the other person's mention count within a second and shows them a highlighted chip.
- A member at "Solo menciones" with a device gets a push; a muted member gets none, only the quiet dot.
- `@all` works the same.
- An edit that takes the word out takes the mentions away.
- `all` and `todos` are refused as usernames, by the app and by request.
- A plain message mentions nobody new.

## Owner's answers (2026-12-13)

- **Who can use it:** everyone in the conversation.
- **Which words:** both `@all` and `@todos`, reserved as usernames.

## Code inspected

- **`private.mentioned_users(body, channel, author)` (O2):** the one rule for who a body mentions, used by `messages_write_mentions` (on send) and `messages_rewrite_mentions` (on edit). It reads `@username` with the same boundaries as the browser.
- **The username rule:** `profiles_username_format`, `username_available()`, and `create-member` and `update-member`, both of which check availability.
- **Push and counts:** `push_audience()` already tells members at `mentions` when they are mentioned and never tells the muted. `my_channels()` counts mentions, and the muted see a quiet dot (O3).
- **Web:**
  - `features/messages/mentions.ts` (`splitMentions`), and the page's `mentionKind`.
  - `MentionPicker.tsx` and the composer's member list.

## Decisions and assumptions

1. **The expansion happens in `mentioned_users()`.** When the body holds `@all` or `@todos` (same boundaries as a username: not after a letter, digit, `.`, `_` or `@`, and a trailing `.` read as punctuation), it returns every active member of the conversation but the author.
   - Every place that already reads mentions works unchanged: the rows, the counts, the push, the edit and the delete.
   - The rows are the same rows as single mentions, so nothing new is stored.
2. **The words are reserved.**
   - A new check constraint `profiles_username_not_reserved` refuses them.
   - `username_available()` answers false for them, so the admin's form says "Ya está en uso", and both Edge Functions refuse them through that check.
   - **Assumed:** nobody in the cloud has either username. The migration would fail and say so if someone did.
3. **The chip:** `@all` or `@todos` is drawn as a chip when the message mentions anyone. It is highlighted (mine) when I am among those mentioned, and plain otherwise, for example when it is my own message.
4. **The @ list** gains one row, "@todos · Todos en este canal", offered when what is typed matches `todos` or `all`. It inserts `@todos`, or `@all` when that was what was typed.
5. **In a direct message,** `@todos` mentions the other person, which is harmless. No special case.
6. **Muted members** get the mention rows (the quiet dot) and no push, as O3 decided for any mention.

## What this task teaches

- **Postgres, one function as the single source of a rule.** Because "who does this body mention" lives in one SQL function, extending it changes sending, editing, counts and pushes at once, with no browser involvement. That is why the browser never writes `mentions` (O2). The rejected path, the browser expanding @all into many `@names` before sending, would be forgeable, would go stale as members change, and would put 50 names in the body.
- **Constraints as reserved words.** A `check` constraint on `profiles.username` refuses `all` and `todos` for every writer, Edge Functions included. Adding it re-checks existing rows, so a conflict would surface at migration time, not later.

## Files to touch

- `CLAUDE.md`, changed first: the `mentions` row, the username limits, O9, and the Later list.
- `supabase/migrations/<new>_mention_everyone.sql`: `mentioned_users()` replaced, the constraint, and `username_available()` replaced.
- `supabase/tests/database/mention_everyone.test.sql`: new.
- `web/src/features/messages/`: `mentions.ts` (the words; `isEveryoneWord`), the page's `mentionKind`, `components/MentionPicker.tsx` (the row), and their tests.
- `web/src/lib/i18n/es.ts`, `en.ts`: "Todos en este canal".
- `web/e2e/mention-everyone.spec.ts`: new.
- `AGENTS.md`: lessons.

## Data model changes

- **`private.mentioned_users()`** expands `@all` and `@todos`.
- **`profiles`** gains the constraint `profiles_username_not_reserved`.
- **`username_available()`** answers false for the reserved words.
- **No new table or column.**

## Requirements

1. Update `CLAUDE.md`.
2. Write the migration.
3. Add pgTAP tests:
   - `@todos` and `@all` mention every active member but the author, never a removed member or a non-member.
   - A trailing `.` still counts. `@allison` (a username that only starts with `all`) mentions only Allison. An email such as `x@all.com` mentions nobody.
   - Muted members get the rows but no push. Members at `mentions` are in the push audience.
   - An edit adding the word adds the rows, and one removing it removes them.
   - The mention counts rise.
   - `all` and `todos` are refused as usernames, by the constraint and by `username_available()`.
4. Run `supabase db reset`, `supabase test db`, `supabase db advisors` and `npm run types`.
5. Make the web changes, with unit tests for `splitMentions` and the picker row.
6. Write `e2e/mention-everyone.spec.ts`:
   - The Done when in two browsers: the count, the highlighted chip, a push through the tests' push service at "Solo menciones" and none when muted, and the edit removing it.
   - `create-member` with `todos` refused.
   - At 360 and 1280 px.
7. Run the shared checks and a full `npm run e2e` twice on a clean database.
8. Tick O9, write the log line and the lessons.

## Safety notes

- Local only. The migration needs pushing to the cloud, and no function changes, so no redeploy.

## Speed budgets affected

- **Budget 1:** a few words and a picker row, about +0.2 kB.
- **`mentioned_users()` on send:** one extra regex test per message.

## Acceptance criteria

- O9's Done when, plus the shared checks.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- From `web/`: typecheck, lint, `npm test`, `npm run size`, `npm run e2e`.

## Manual test steps

1. Run `supabase db reset`, then `npm run dev`. Sign in as `ana`, and as `beto` in a private window, both members of `general`.
2. Ana types `@to`: the list offers "@todos · Todos en este canal". She sends "@todos reunión a las 3".
3. Beto's `general` shows a mention count, and the chip is highlighted for him.
