# 004 — Design system

## Goal

FMRoom gets its look, built once and reused everywhere: the tokens in `globals.css`, about twenty base components in `components/ui/`, a light and a dark theme that follow the device, FMR's monogram as the app icon, and a page at `/design-system` that shows all of it for your approval.

## Feature

**D1 — Design system.** Done when: I have approved `/design-system` at 1280 px and at 360 px in both themes.

## The interview (2026-12-08)

- **Palette, chosen by you:** background white `#FFFFFF` and soft `#F7F6F3`; buttons and links purple `#6A2FD6`; text and sidebar forge black `#0B0B0D` (FMR); text on black iron `#ECE6DA` (FMR); mentions, live and due today ember `#FF5A11` (FMR); errors, overdue and delete cherry `#C21E0E` (FMR).
- **Themes:** light and dark, following the device, with a switch in Settings.
- **App icon:** the chrome monogram cut from the center of FMR's vinyl logo, on forge black.
- **`PRODUCT.md`** written from `CLAUDE.md` only, as you approved; the design skill reads it.
- Not taken from FMR's "Forge Floor": the stencil type, the grain, the heat gradient. They belong to the website.

## Docs read

- **The design skill (`impeccable`):** its product interview, its guide for new visual work, its rules for working screens ("Operate"), and its quality floor. For a working screen the visual world lends only type, palette, density and one signature move; navigation and controls stay standard. Your palette pins the world, so the skill's step that rolls a random direction does not apply: the brief wins.
- **FMR's own design system** (`/Users/danielc/dev/forestmr/DESIGN.md`) and the logo (`public/brand/logo.png`, 1254 px).
- **Tailwind 4** (`node_modules/tailwindcss/theme.css`): the defaults live in namespaces (`--color-*`, `--radius-*`, `--shadow-*`, `--text-*`…), and a namespace is removed with `--color-*: initial` inside `@theme`. To confirm in the built CSS.
- To read at build time: `@base-ui/react` 1.9.0 (the props of Dialog, Menu, Popover, Tooltip, Tabs, Select, Checkbox, Switch, RadioGroup and Toast, and how it marks states with `data-*` attributes) and `lucide-react` 1.89.0.

## Code inspected

S3 is on `feat/s3-app-shell`. `globals.css` holds only `@import 'tailwindcss'`. `PagePlaceholder`, `UpdatePrompt` and the `/settings` language buttons use Tailwind's default classes, which stop working once the defaults are removed; D1 rebuilds them from the system. The icons are the FM placeholder from S3, drawn by `scripts/render-icons.ts`.

## Decisions and assumptions

**Colors, checked for contrast** (WCAG ratios computed for every pairing; variants derived in OKLCH, same hue, lightness moved only as far as needed):

| Role | Light | Dark |
| --- | --- | --- |
| Ground / soft ground | `#FFFFFF` / `#F7F6F3` | `#0B0B0D` / `#131316` (FMR forge) |
| Raised surface (menus, dialogs) | `#FFFFFF` with a shadow | `#1B1C20` (FMR forge-3) |
| Text | `#0B0B0D` (19.7:1) | `#ECE6DA` (15.8:1) |
| Secondary text | `#6C7077` (4.97:1, steel darkened) | `#9A9EA5` (7.3:1) |
| Control border | `#8B8F96` (3.2:1) | `#65686D` (3.5:1) |
| Hairline divider (decorative) | a light warm grey | `#2A2D31` (FMR anvil) |
| Action: buttons, links, focus ring | `#6A2FD6`, white on it (7.0:1) | `#916BFF`, black on it (5.4:1); the given purple is 2.8:1 on black |
| Attention: mentions, live, due today | `#FF5A11` as a fill with black text (6.3:1); `#C94303` when it is text (4.9:1) | `#FF5A11` (6.3:1) |
| Danger: errors, overdue, delete | `#C21E0E` (6.0:1) | `#EC4D39` (5.3:1); the given cherry is 3.3:1 on black |
| Sidebar, both themes | `#0B0B0D`, iron text (15.8:1), steel secondary (7.3:1) | same |

- **The signature move is the black sidebar in both themes:** FMR's forge black as the shell, iron text, purple for the channel you are in, ember for what needs you. Everything else is quiet.
- **Color is meaning only:** purple acts, ember asks for attention, cherry warns. Every state also carries a word or an icon.
- **Tokens in three layers** in `globals.css`: primitives (the hex values above), semantic roles (`--surface`, `--text`, `--text-muted`, `--action`, `--attention`, `--danger`, `--border`, `--divider`, `--sidebar`…) set per theme, and component tokens where a component needs its own (`--button-height`, `--avatar-size-*`). Only semantic names reach Tailwind's theme, so classes read `bg-surface`, `text-muted`, `bg-action`. Tailwind's default colors, radii, shadows and text sizes are removed; spacing (4 px steps) stays.
- **Themes:** light values on `:root`; dark values under `prefers-color-scheme: dark` unless `data-theme="light"` is set, and under `data-theme="dark"` always. `lib/theme.ts` keeps the choice (device, light, dark) on the device. **A five-line inline script in `index.html`** applies a saved choice before the first paint, so there is no flash; P1 adds its hash to the content security policy. The switch goes on `/settings` beside the language; A5 builds the rest of Settings.
- **`theme-color` and the manifest colors become forge black** in both themes: the phone's status bar matches the black sidebar.
- **Type: the device's own font** (San Francisco on Apple, Roboto on Android, Segoe on Windows), as your D1 spec says unless you approve a typeface. No font file to download, nothing to wait for. Scale: caption 12, small 14, body 16, title 18, heading 22, with fixed line heights; inputs never under 16 px (an iPhone zooms otherwise); tabular numbers for times and counts. If you want a brand typeface instead, see the question with this prompt.
- **Shape and depth:** FMR's near-square corners, 3 px for controls and panels and 6 px for menus, dialogs and sheets; round only for avatars, unread dots and counts. One soft shadow with an offset, for things that float (menus, popovers, dialogs, toasts). No gradients, glass, grain or glow.
- **Motion:** opacity and transform only, 120–200 ms, ease-out; off under reduced motion; content from the cache never animates in.
- **Browser surfaces themed too:** text selection, the caret, scrollbars, focus rings (2 px purple with an offset), link underlines.
- **Components** in `components/ui/`, each taking props, calling nothing, using token classes only:
  - Hand-built: `Button` (primary, secondary, ghost, danger; sizes; loading), `IconButton` (always with a label), `Input`, `Textarea`, `Badge` (neutral, attention, danger; count and dot), `Avatar` (picture or initials, sizes, space reserved), `Skeleton`, `EmptyState` (one line, at most one action), `Icon` (lucide icons at token sizes), `Mark` (the monogram and the name).
  - Wrapping Base UI, for keyboard and screen-reader behavior: `Dialog`, `Sheet` (from the side on desktop, from the bottom on a phone), `Menu`, `Popover`, `Tooltip`, `Tabs`, `Select`, `Checkbox`, `Switch`, `RadioGroup`, `Toast`.
  - Every interactive one has hover, pressed, focus-visible and disabled states and a 44 px touch target.
- **`/design-system`** shows every token (each color with its contrast ratio written beside it), the type scale, radii, shadow, motion, every component in each state, and a small sidebar and message sample. Both themes side by side on a wide screen, one above the other on a phone. **Left out of the production build:** the route stays in the route tree, but in production it renders "not found" and the showcase code is removed, because it is imported only when `import.meta.env.DEV` is true.
- **Restyled from the system:** `PagePlaceholder`, `UpdatePrompt`, and the language buttons on `/settings` (as a `RadioGroup`).
- **Icons:** the monogram cut from `logo.png` (a center square), kept at `web/scripts/monogram.png`, and drawn on forge black at 192, 512, 512 maskable and 180 px by `scripts/render-icons.ts`; `favicon.svg` becomes a PNG favicon. The placeholder SVG goes. `Mark` uses a small WebP of the monogram.
- **New dependencies:** `@base-ui/react` 1.9.0 (unstyled, accessible overlays and form controls; only the components imported are shipped) and `lucide-react` 1.89.0 (each icon imported by name).

**Git:** branch `feat/d1-design-system` from `feat/s3-app-shell`.

## What this task teaches

- **Measuring color instead of eyeballing it.** Every token pairing has a computed contrast ratio, and the variants that failed (purple and cherry on black, ember and steel as text on white) were moved in OKLCH, a color space where "lightness" matches what the eye sees, so the hue stays recognisably yours. The rejected alternative, picking lighter shades by eye, usually passes on the screen it was picked on and fails on a phone in the sun.
- **Two themes from one set of names.** Components never say "white" or "black"; they say "surface" and "text", and each theme fills those names in. The rejected alternative, Tailwind's `dark:` variant on every class, doubles every class and lets one forgotten `dark:` ship a white box in dark mode.

## Files to touch

- `web/src/styles/globals.css` — every token, the theme reset, base styles
- `web/src/components/ui/*.tsx` — the components above, with tests beside them
- `web/src/routes/design-system.tsx`, `web/src/features/design-system/` (the showcase, development only)
- `web/src/lib/theme.ts` (+ test); `web/index.html` (the inline theme script, `theme-color`)
- `web/src/components/PagePlaceholder.tsx`, `UpdatePrompt.tsx`; `web/src/routes/settings.tsx`; `web/src/lib/i18n/{es,en}.ts` (new labels)
- `web/scripts/render-icons.ts`, `web/scripts/monogram.png`; `web/public/` icons; `web/vite.config.ts` (manifest colors)
- `web/e2e/design-system.spec.ts`; `web/src/styles/contrast.test.ts`
- `PRODUCT.md` (written); `DESIGN.md` (written at the end from the built system, as the design skill does); `CLAUDE.md` (box, log, the open question on colors and logo closed); `AGENTS.md` (anything learned)

## Data model changes

None.

## Requirements

1. Branch; install `@base-ui/react` and `lucide-react`.
2. Tokens and themes in `globals.css`; confirm in the built CSS that `bg-red-500`, `rounded-xl`, `shadow-lg` and `text-sm` produce nothing.
3. `lib/theme.ts`, the inline script, the switch on `/settings`.
4. The components, reading Base UI's real props first.
5. The monogram icons.
6. `/design-system`, development only.
7. Restyle the three existing pieces.
8. Tests (below), then the checks, then one round of screenshots at 1280 and 360 in both themes, one batch of fixes, at most one more round.
9. `DESIGN.md` from what was built.
10. Ask for your approval of the page; tick the box only after it.

## Safety notes

- The logo is FMR's; only a crop of it enters the repo. No font or icon is fetched from another site at run time.
- The inline script reads one value from `localStorage` and sets one attribute; it never runs anything else.

## Speed budgets affected

- **Budget 1:** Base UI and lucide add only what a first-screen page imports; today no first-screen page imports them except the update notice. Measured.
- **Budget 2:** the tokens and component styles grow the CSS; measured against 20 kB.
- **Budget 4:** no web font to download, so first paint is unaffected.

## Acceptance criteria

- You approve `/design-system` at 1280 px and 360 px, in light and in dark.
- A contrast test reads the token values and fails if any text pair drops under 4.5:1 or any control border or focus ring under 3:1, in either theme.
- In the production build, `/design-system` shows "not found" and no showcase code is in any chunk.
- Shared checks: 360 px and 1280 px with no sideways scroll; every new string in both dictionaries; `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build` and `npm run e2e` pass.

## Checks to run

From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run size`, `npm run e2e`; the built CSS searched for Tailwind's removed defaults; the production chunks searched for showcase code; screenshots at 1280 and 360 in both themes.

## Manual test steps

1. `cd web && npm run dev`, open `http://localhost:5173/design-system`.
2. Read it at full width: both themes side by side, every color with its contrast ratio, every component in each state. Tab through it: every control shows a purple focus ring.
3. Narrow the window to 360 px (or DevTools → device toolbar): the themes stack, nothing scrolls sideways.
4. Open `/settings`, choose Dark, then Light, then Device: the page follows; reload: the choice stays, with no flash of the other theme.
5. `npm run build && npm run preview`, open `http://localhost:4173/design-system`: "not found". Install the app from Chrome's address bar: the monogram is the icon.

## Changes made during the build

- **Hover and selected tints:** the contrast test failed 8 pairs on its first run. The tints were kept visibly apart from their grounds, and four derived text variants moved instead (light secondary `#656970`, light ember text `#BC3E01`, dark purple `#9878FF`, dark cherry `#F85843`). The owner's six colors are unchanged.
- **The sidebar is a `data-theme="dark"` island** in both themes, so its focus ring and every control inside it take the dark tokens. A new `--shell` role keeps it forge black, and the dark page sits one step above it (`#131316`, soft `#17171B`, raised `#1B1C20`), so the island reads in dark too (from the finish review).
- **Added to the system:** `Field` (label, hint, error, wired for screen readers), `Mark`, `NavItem` (the 44 px sidebar row with read, unread, mention, current, private and muted states) and `Mention` (anyone's is a purple tint, mine is ember). `lib/format.ts` starts with `pluralForm()`. The `action` tone was removed from `Badge`: one color per meaning.
- **Toasts load lazily:** a toast provider around the app cost 11 kB of the first screen. `showToast()` uses Base UI's standalone manager (0.3 kB); the toaster is a lazy chunk in `__root.tsx`.
- **Icons:** the monogram is cut out by brightness (a circle only removes the label ring) and drawn on forge black; a contrast-stretched cut for 24 px (`mark-48.webp`). `render-icons.ts` waits for the image to decode and paint, after a blank black tile came out once. Every raster carries its origin, with no local path.
- **Precache:** `webp` added; install icons left out (`includeManifestIcons: false`).
- **Type check:** tests have their own `tsconfig.test.json` (Node types); `scripts/` moved to `tsconfig.e2e.json` (Node and DOM types).
- **The design skill's process:** `PRODUCT.md` written first, as approved; no direction was rolled because the owner's palette pinned it, recorded with the owner's acceptance; two rounds of the skill's finish review (fix, then fix), all findings resolved; `DESIGN.md` and `.impeccable/design.json` written by its documenter from the build.
- **Loading loops** allowed by the owner as the one exception to the 200 ms motion limit.
