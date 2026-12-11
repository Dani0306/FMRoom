# 034 — Speed pass and launch

## Goal

Every speed budget measured, with its number in the project log: the network-bound ones on the live app at https://room.forestmediarecords.com, the data-heavy ones on the same production build against the local stack. A worst-case pass with extreme data. Every check in the Definition of done shown passing, with its evidence. Whatever fails is fixed here.

## Feature

P3 — Speed pass and launch. Done when: "every budget passes and every check in Definition of done passes."

## Docs read

- Lighthouse's CLI (`--form-factor=mobile`, its default simulated throttling of a slow 4G and 4× CPU, `--only-categories=performance`, `--output=json`, the `CHROME_PATH` variable for the installed Chrome). To be re-read in the installed package before running.
- Chrome's debugging protocol: `Network.emulateNetworkConditions` (Fast 4G) and `Emulation.setCPUThrottlingRate` (4×), as the build specs already use.
- The `break-ui` skill (AGENTS.md §4: "for the worst-case pass in P3"), loaded before the worst-case work.

## Code inspected

- `e2e/messages.build.spec.ts` (budgets 5, 6, 7, 9 on the local production build, in the `budgets` project since 032), `e2e/build.spec.ts` (offline reopen), `.size-limit.js` (budgets 1 and 2), `e2e/helpers.ts` `isApiRead()` (budget 8).
- `scripts/measure-regions.ts` (a Node script run from `web/`, the pattern for a measuring script).
- The Definition of done, item by item, against the specs that already prove it (table below).

## Decisions and assumptions

- **Split measuring (the owner's answer).** On the live app: budgets 3 (repeat open offline), 4 (cold sign-in page, and Lighthouse), 5 (a channel seen before), 6 (sending) and 8 (requests). As a test account the owner creates in production, in **two** private test channels (5 needs a channel to switch back to) that the script creates with about 10 invented messages in all, archived at the end. On the same production build against the local stack: 7, 9 (500 messages) and the worst-case pass. Budgets 1 and 2 are read from the cloud build itself (`npm run build:cloud`, then size-limit).
- **The test account's password never reaches me.** The owner writes `MEASURE_USERNAME` and `MEASURE_PASSWORD` in the git-ignored `web/.env.measure.local`; `scripts/measure-live.ts` reads it. The owner runs it (`npm run measure:live`), or tells me to, each time (running it is running against the cloud project).
- **What the live script writes:** two private channels (`medidas-a`, `medidas-b`, only the test account in them), about 10 invented messages, then both archived. Nothing else; nobody else sees them. It reads nothing but the test account's own data.
- **Lighthouse as a pinned dev dependency (the owner's answer):** `npm run lighthouse` runs it on the installed Chrome against the live `/login`, mobile, performance only, and prints the score. Never shipped; its install scripts are read before any is approved (AGENTS.md §11, npm 11).
- **Worst-case pass, locally.** The data model's limits stand (display names up to 60, channel names up to 50, usernames 3–20): "200-character names" becomes the longest each field allows, plus a check that the database refuses 200. Then one-letter display names, a 4,000-character message with no spaces, a channel with 5,000 messages, 60 channels in the sidebar. Each screen at 360 and 1280 px in both themes; screenshots looked at.
- **Definition of done.** Each item mapped to its evidence. Three need new work: 18 (a new `@slow` test, a device offline for over five minutes, past its token's life), 25 (a new test doing the whole flow with the keyboard alone), 27 (this task's measurements). Item 28's cloud advisors and P1's steps 6 and 8 are the owner's to confirm.

| # | Check | Evidence |
| --- | --- | --- |
| 1–6 | Accounts | `accounts.spec`, `auth.spec`, `admin.spec`, pgTAP; 032 |
| 7–10 | Channels | `create-channel`, `browse`, `members` specs, pgTAP |
| 11–17 | Messaging | `messages`, `direct-messages`, `edit-delete`, `replies`, `attachments`, `voice` specs; 17 by hand in M7 |
| 18 | Five minutes offline | **new `@slow` test** |
| 19–20 | Unread, mentions | `unread`, `mentions`, `notify`, `push` specs |
| 21 | A notification pressed on a phone | P2, by hand |
| 22–23 | Search, tasks | `search`, `tasks` specs |
| 24 | Installed on both phones, push with the app closed | P2, by hand |
| 25 | The whole flow at 360 px on a phone; with the keyboard alone on a desktop | P2 by hand; **new keyboard test** |
| 26 | Labels and the notification's language | `auth.spec`/`profile.spec` language, `push.spec`; P2 by hand |
| 27 | Every budget on the deployed build | **this task** |
| 28 | All checks; advisors clean | the checks below; **the cloud advisors: the owner** |

## What this task teaches

- **Measuring instead of guessing** (gap 10). A budget measured on a laptop's local stack says nothing about the 177 ms to Virginia; one measured live says nothing about 500 messages nobody has sent yet. Each budget is measured where its cost lives. The rejected alternative, filling production with test data to measure everything live, would leave invented messages in the real database forever (they are never hard-deleted).
- **Lighthouse's score is a model, not a stopwatch.** It replays the load under simulated slow 4G and a slow phone CPU and scores what it predicts. Our own timings (cold `/login` at 0.83 s in A2) measure what happened. Both are kept: the score is the budget, the timing explains it.

## Files to touch

- `web/package.json`, lockfile: `lighthouse` (exact version, dev); scripts `lighthouse`, `measure:live`.
- `web/scripts/measure-live.ts`, `web/scripts/lighthouse.ts`.
- `web/.env.measure.example` (committed, names only); `web/.gitignore` already ignores `*.local`.
- `web/e2e/worst-case.build.spec.ts` (the `budgets` project: alone, on the production build); `web/e2e/offline-five-minutes.spec.ts` (`@slow`); `web/e2e/keyboard-only.spec.ts`.
- Whatever the measurements or the worst-case pass find broken.
- `CLAUDE.md` (P3's box, the budgets' numbers in the log), `AGENTS.md` §11, `README.md` (how to measure after a deploy).

## Data model changes

None expected.

## Requirements

1. `npm run lighthouse`: the live `/login`, mobile, performance; prints the score and the main timings; fails under 90.
2. `npm run measure:live`: reads `.env.measure.local`; signs in as the test account; creates or reuses `medidas-a` and `medidas-b`; measures 3, 4 (cold `/login`, throttled), 5, 6 and 8 as the build specs do, throttled where the budget says so; prints each number against its budget; archives both channels at the end (`--keep` to keep them for a second run). Never logs a message body or the password.
3. Budgets 1 and 2 from `npm run build:cloud` then size-limit.
4. The worst-case spec: the data above, in a fresh channel and fresh people; the screens at 360 and 1280 in both themes; budget 5 and 9 measured in the 5,000-message channel; the sidebar with 60 channels scrolling with no long task; the database refusing a 200-character name.
5. The five-minutes-offline test (`@slow`): Beto's device offline 5.5 minutes while Ana sends 5 messages; back online, all 5 appear once, in order.
6. The keyboard-only test: sign in, open a channel, send text, attach a picture, record a voice note (fake microphone), make a task from a message, search, with `keyboard.press`/`type` only.
7. Everything that fails: fixed, then measured again.

## Safety notes

- Production: only the test account's own channels and messages, invented text, archived at the end; the owner runs or approves each live run. No SQL, no migration, nothing else against the cloud.
- The test account's password lives in `web/.env.measure.local` only; the script never prints it.
- Lighthouse runs on this Mac against the public sign-in page.

## Speed budgets affected

All nine are measured; any fix is measured again before and after.

## Acceptance criteria

P3's Done when: every budget passes (with its number in the log) and every Definition of done item has passing evidence (the table). Plus the shared checks.

## Checks to run

From `web/`: typecheck, lint, `npm test`, `npm run size` (and on the cloud build), `npm run build`, `npm run e2e` twice under the disk watchdog, `npm run e2e:slow` (the five-minutes test and the token-life test), `npm run lighthouse`, `npm run measure:live` (with the owner's go-ahead). From the project folder: `supabase test db`, `supabase db advisors`; the cloud advisors by the owner.

## Manual test steps

1. On `/admin` at the live app, create a test person (for example `medidas`, name "Medidas", Miembro). In a private window sign in as them and choose a password.
2. Copy `web/.env.measure.example` to `web/.env.measure.local` and fill in that username and password (never in the chat).
3. Run `npm run measure:live` from `web/` (or tell me to): it prints each budget with its number. Their two channels end archived.
4. Run `npm run lighthouse`: the score.
5. Confirm P1's leftovers: `supabase db advisors --remote` reports nothing; Authentication → Sign In / Providers shows tokens of 300 s (step 6); Realtime → Settings has "Allow public access" off (step 8).
6. After P3, the test person can be removed on `/admin` (Eliminar de FMRoom).
