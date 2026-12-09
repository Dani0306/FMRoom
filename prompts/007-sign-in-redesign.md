# 007 — Sign-in redesign and FMR's vinyl logo

## Goal

The sign-in page follows the owner's reference: one calm centered column, the logo on top, labelled fields with a leading icon, one wide button. FMR's official vinyl logo replaces the monogram there, and a record that spins becomes the app's loading sign, starting with signing in.

## Feature

A change to A2's page and an addition to D1's design system, asked for by the owner on 2026-12-09 with a reference image. A2's Done when must still pass; the design-system rule applies ("add it to the system and its page first, then use it").

## The owner's answers (2026-12-09)

- **Logo:** "use the vinyl logo and make it spin when loading, that's a good branding idea."
- **Button:** purple, as the palette says (not the reference's black).
- **Top and link:** the FMR logo centered with "FMRoom" under it; the "Iniciar sesión" heading read by screen readers only; "¿Olvidaste tu contraseña?" stays, small and centered, under the button (A4 needs it).

## What I found

- **The two uploaded files are byte-for-byte the logos already used** (`md5` identical to `forestmr/public/brand/logo.png` and `logo-512.webp`). The monogram was cut from this exact record.
- **At real sizes** (rendered on white and on forge black): 96 px is excellent; 48 px clear; **at 24 px on black the record disappears**, only the label's shine remains. The sidebar is forge black in both themes, and a dark app icon has the same problem.
- **Left in `web/public/`, the 1.2 MB `logo.png` would be downloaded and precached by every phone** (the worker precaches every `png` in `public/`).

## The reference, translated into the system

- One centered column, about 22 rem wide, starting in the upper third of the screen; nothing else on the page.
- Top: the vinyl logo (96 px) and "FMRoom" under it, both centered.
- Labels above the fields, small; each field with a leading icon (a person for the email, a lock for the password), muted, inside the field.
- One wide button, full width, purple (`Button` primary). "¿Olvidaste tu contraseña?" small and centered under it.
- **The reference's pale blue fields are Chrome's autofill colour.** Autofilled fields will take the system's selected tint (`--surface-selected`, a faint purple) with the text colour kept, so autofill looks designed in both themes rather than like the browser's default.

## Decisions

- **`Input` gains an `icon` prop:** a leading lucide icon, muted, inside the field, with the text padded past it. Shown on `/design-system` first.
- **`Vinyl` joins the design system:** FMR's record as an image, at `md` (48 px) or `lg` (96 px), with a `spinning` prop. When spinning it turns at **33⅓ rpm (1.8 s a turn)**, a real record's speed; it uses only `transform` and stops under reduced motion. That is the loading-loop exception you approved in D1. A spinning `Vinyl` with a `label` is announced as busy (`role="status"`); a still one is decorative. Shown on `/design-system`, still and spinning.
- **Below 32 px the record is not used** (it vanishes on dark grounds): small loading signs (inside a button) keep the existing icon spinner.
- **Signing in:** while the request is out, the record on top spins and the button is busy (disabled, `aria-busy`) without its own spinner, so there is one loading sign, not two.
- **The logo files:** the originals move to `web/scripts/brand/` as sources (not served). A 192 px WebP (`public/brand/vinyl-192.webp`, for 96 px on sharp screens) is the only copy served; its origin is embedded. The duplicates in `public/brand/` are removed.
- **The heading:** "Iniciar sesión" stays the page's `h1`, visible to screen readers only, so the page still has a name.
- **App icon and the 24 px sidebar mark keep the monogram** (owner's answer, 2026-12-09: "Keep the monogram there"): the record does not read at those sizes on black.

## What this task teaches

Nothing from the gap list; it is design work on the existing system. One note: **theming browser-drawn states** (autofill) is the same idea as theming selection and focus in D1. The browser draws them unless the design says otherwise.

## Files to touch

- `web/src/components/ui/Input.tsx` (`icon`), `web/src/components/ui/Vinyl.tsx` (new), `web/src/styles/globals.css` (autofill; the record's turn), `web/src/features/design-system/Showcase.tsx`
- `web/src/features/auth/components/LoginForm.tsx` (the header, the icons, the spinning record), `web/src/routes/login.tsx` (the column)
- `web/public/brand/` (`vinyl-192.webp` in, `logo.png` and `logo-512.webp` out), `web/scripts/brand/` (sources)
- Tests: `LoginForm.test.tsx` (the record spins while sending), `ui.test.tsx` (`Vinyl`, `Input` icon), e2e screenshots at 360 and 1280 in both themes
- `CLAUDE.md` (log; the A2 bullet describing the page), `DESIGN.md` (the two components, the autofill rule)

## Requirements

1. Branch `feat/sign-in-redesign` from `feat/a2-sign-in`.
2. Move the sources; produce and embed `vinyl-192.webp`.
3. `Input` icon, `Vinyl`, the autofill rule; on `/design-system`.
4. The sign-in page as described.
5. Checks: typecheck, lint, tests, build, size, e2e (A2's Done when still passes); screenshots of `/login` at 360 and 1280, light and dark, looked at once, fixes batched, at most one more look.
6. Docs; commits.

## Safety notes

None beyond A2's: no password is logged, stored or shown.

## Speed budgets affected

- Budget 1: `Vinyl` and the icons join the login chunk, not the first screen. Measured.
- Budget 4: one 192 px WebP (about 10 kB) on the first visit to `/login`; measured cold and throttled as before.

## Acceptance criteria

- `/login` matches the reference's layout in the system's tokens, at 360 and 1280 px, in both themes; the record spins while signing in and stops after; no sideways scroll.
- A2's Done when passes unchanged.
- Shared checks pass.

## Manual test steps

1. `cd web && npm run dev`, sign out if needed, open `http://localhost:5173/login`.
2. The record and "FMRoom" on top, two labelled fields with icons, the purple button, the link under it.
3. Sign in as `beto@fmroom.test` / `fmroom-local` on a slowed connection (DevTools → Network → Slow 4G): the record spins until you are in.
4. Let the browser autofill the email: the field takes a faint purple tint, not Chrome's blue.
5. Switch to dark (Settings → Tema → Oscuro), sign out: the page holds in dark.
