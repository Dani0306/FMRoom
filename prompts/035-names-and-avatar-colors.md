# 035 — Names that stand out, a color per person, one theme everywhere

## Goal

In a conversation an author's name reads clearly apart from the message under it, and a person with no picture has initials on a color of their own, the same everywhere, so people are easier to tell apart. And the whole app is in one theme: the sidebar (and the phone's channel list) is no longer forge black inside the light theme.

## Feature

A refinement of D1 (the design system) and M2 (the message list), asked for by the owner after P2. No feature box changes. D1's rules still hold: tokens only, 4.5:1 for text, both themes, the sidebar a dark island.

## Docs read

None new: tokens, `@utility` and the `bg-(--var)` shorthand are already used in `globals.css` and `Avatar.tsx` (`size-(--avatar-sm)`).

## Code inspected

- `components/ui/Avatar.tsx`: initials on `bg-surface-pressed`, `text-text`, for every person without a picture; 12 call sites, each with the person's id at hand.
- `features/messages/components/MessageRow.tsx`: the author's name is `font-semibold text-text`, the body `text-body` in `text-text`: the same color (`--forge` #0B0B0D in light, `--iron` #ECE6DA in dark), so only the weight separates them.
- `styles/globals.css`: primitives in `:root`, roles in `[data-theme='light']` and `[data-theme='dark']`, all hex; `styles/contrast.test.ts` resolves the roles and checks every pair.
- `lib/initials.ts` (P3): graphemes, letters only.

## Decisions and assumptions

- The owner's answers: message text becomes a softer dark grey and names go bold (names stay `--text`); one color per person everywhere, picked from their id.
- A new role `--text-message` for message bodies only: light `#3A3D44` (about 10.6:1 on white), dark `#C9C4B9` (about 10:1 on `#131316`). Quotes, the deleted line and captions keep `--text-muted`; names, headings and the rest of the app keep `--text`.
- Names: `font-semibold` → `font-bold` in the message row (the clickable name and the plain one).
- 12 avatar colors, each a pair of roles per theme: `--avatar-N-bg` and `--avatar-N-ink`. Light: a soft tint with a deep ink of the same hue; dark: a deep tone with a light ink. Hues spread round the wheel; none is the ember of "what asks for you" or the cherry of danger at full strength, so a circle is never read as an alert. Each ink is at least 4.5:1 on its ground (initials are text), checked by the contrast test in both themes.
- The color is chosen by a small hash of the person's id (`lib/avatar-hue.ts`, FNV-1a, mod 12), so it is the same on every device and in every list, and needs no database change. With 12 colors, two people in a big channel can share one (the owner accepted this).
- `Avatar` takes `hue` from the call site as the person's id (`colorKey`); with none it hashes the name. A picture covers the color, as today.
- The per-color CSS: `[data-avatar='N'] { --avatar-bg: var(--avatar-N-bg); --avatar-ink: var(--avatar-N-ink) }`, so the island and overlays pick their theme's pair by inheritance; `Avatar` uses `bg-(--avatar-bg) text-(--avatar-ink)`.
- **One theme everywhere (the owner, 2026-12-11):** the sidebar stops being a dark island. `Sidebar.tsx` loses `data-theme="dark"`; `--shell` becomes `--paper-soft` (#F7F6F3) in light, a soft panel with a divider line against the conversation, and stays forge black in dark. Every sidebar piece (`NavItem`, the counts, the filter field, the mark) already takes the theme's tokens, so it follows; the contrast test gains the sidebar's pairs on `shell` in light. The FMR mark keeps its forge-black tile (it is the app icon). This reverses D1's "signature" and the rule in `AGENTS.md` section 3, both rewritten, with a line in the project log.
- `/design-system` shows the 12 circles in both themes, and a message row with the new name and body.

## What this task teaches

Nothing from the gap list; it is design-system work.

## Files to touch

- `web/src/styles/globals.css`: the primitives, `--text-message`, the 24 avatar roles per theme, the 12 `[data-avatar]` rules, `--color-text-message` in the theme mapping.
- `web/src/styles/contrast.test.ts`: `text-message` on every ground; each avatar ink on its ground.
- `web/src/lib/avatar-hue.ts` (+ `avatar-hue.test.ts`): stable, in range, spread over 12.
- `web/src/components/ui/Avatar.tsx`: `colorKey` prop, `data-avatar`.
- The 12 call sites: pass the person's id.
- `web/src/features/messages/components/MessageRow.tsx`: bold names, `text-message` body.
- `web/src/features/channels/components/Sidebar.tsx`, `components/ui/NavItem.tsx` (its comment): no island.
- `web/src/routes/design-system.tsx`, `DESIGN.md`, `AGENTS.md` section 3: the palette, the one-theme rule.

## Data model changes

None.

## Requirements

1. Message bodies use `--text-message`; names in a message row are bold `--text`.
2. Initials sit on the person's own color, the same in the message list, sidebar, member panel, task list, mention list, dialogs and Settings.
3. Every new pair passes the contrast test in both themes, inside the sidebar island too.
4. Nothing moves: the circle's size is unchanged.
5. In the light theme nothing is dark: the sidebar on a desktop and the channel list on a phone are light; in the dark theme everything is dark.

## Safety notes

None.

## Speed budgets affected

Budget 2 (CSS): a few hundred bytes of tokens. Budget 1: the hash, under 0.1 kB. Measured with `npm run size`.

## Acceptance criteria

The requirements above, plus the shared checks: 360 px and 1280 px, both themes, typecheck, lint, `npm test`, `npm run size`.

## Checks to run

`npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e` (twice), screenshots of a conversation, the sidebar and the member panel at 360 and 1280 in both themes.

## Manual test steps

1. `supabase start`, then `cd web && npm run dev`; sign in as `ana` / `fmroom-local`.
2. Open `general`: names are bold and black, message text a dark grey; Ana, Beto and Caro each have their own color.
3. Open the members panel and the sidebar's direct messages: each person keeps the same color.
4. Switch to dark in Settings: the same people, the same order of colors, light initials on deep circles.
5. Settings → Tema → Claro (or Dispositivo with the Mac in light): the channel list on a phone width and the sidebar on a desktop are light, like the conversation. Oscuro: all dark.
6. Open `/design-system` and look at the twelve circles in both themes.
