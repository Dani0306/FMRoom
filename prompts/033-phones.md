# 033 — Phones

## Goal

FMRoom works on a real iPhone and a real Android phone, installed to the home screen, against the deployed app: the composer stays above the keyboard, nothing sits under the notch or the home bar, and every P2 item is confirmed by the owner on both phones.

## Feature

P2 — Phones. Done when: "every item above is confirmed on both phones, and the Platform checks in Definition of done pass" (24: installed on both, opens without browser bars, receives a push with the app closed; 25: the whole flow at 360 px on a phone and with the keyboard alone on a desktop; 26: every label changes with the language, the notification arrives in the receiver's language).

## Docs read

- MDN, `VisualViewport` (`height`, `offsetTop`, `resize` and `scroll` events): the part of the page the person sees, which shrinks when the on-screen keyboard opens. To be re-read before building.
- The `viewport` meta's `interactive-widget` (Chrome 108+): `resizes-content` makes Android Chrome shrink the layout viewport, and so `dvh`, when the keyboard opens; Safari ignores it.
- WebKit's notes on web apps (CLAUDE.md → Reference docs): push only in the installed app, permission only from a press; `env(safe-area-inset-*)` with `viewport-fit=cover`.

## Code inspected

- `index.html`: `viewport-fit=cover` is set; no `interactive-widget`.
- `routes/_app.tsx`: the shell is `h-dvh overflow-hidden`; the conversation, its composer and the sidebar sit inside it.
- `features/messages/components/Composer.tsx`: `py-2`, nothing for the home bar; the file input has no `accept` (both phones offer the camera for any file input).
- `components/ui/Sheet.tsx` and `Toast.tsx` already pad for `safe-area-inset-bottom`; nothing else uses the insets.
- `components/ui/Input.tsx`, `Textarea`: `text-body` (16 px), so no zoom on press.
- `vite.config.ts` manifest: standalone, theme and background `#0b0b0d`, a maskable icon.
- `use-long-press.ts` (M4/M5), `features/notifications/` (O4: the iPhone install steps, permission on a press).

## Decisions and assumptions

- **The shell's height follows the visible part of the screen.** A small `lib/viewport.ts` sets `--app-height` on `<html>` from `visualViewport.height` (and keeps the page scrolled to the top when iOS shifts it to show a field); the shell uses `h-(--app-height)` with `100dvh` before it is known. Android also gets `interactive-widget=resizes-content`, so its layout shrinks on its own. No library.
- **Safe areas where the content meets an edge:** the shell pads left and right (landscape notch) and its top (`safe-area-inset-top`, zero unless the system draws over the page); the composer, the sidebar's bottom row and the scrolling pages pad their bottom with `max(their padding, env(safe-area-inset-bottom))`. On a phone without a notch every inset is 0 and nothing moves.
- **Back:** under 768 px, the list (`/channels`) and a conversation are two history entries, so Android's back and the in-app back go from a conversation to the list. An open sheet or dialog is not a history entry: back leaves the page and the overlay with it. Written as the expected behaviour for the owner to judge on the phone; changing it is a later task if it feels wrong.
- **The phones test the deployed app** (AGENTS.md: a service worker needs HTTPS). The owner redeploys with `npm run deploy` after this task's code is merged into what they deploy.
- **Automated, in Chrome's phone emulation** (Playwright `isMobile`, `hasTouch`, a 390 × 844 screen): no field under 16 px, no sideways scroll on every screen, the composer's bottom inside the screen after `--app-height` shrinks (a keyboard simulated by a smaller `visualViewport`). Real keyboards, notches, install, push and the camera cannot be automated: they are the owner's checklist.
- Assumption: one iPhone on iOS 17 or later and one Android phone on a current Chrome.

## What this task teaches

- **Service workers and installable apps, on the device** (gap 6). The same build behaves differently installed: on an iPhone, push exists only in the Home Screen app, which has its own storage (sign in again there). The rejected alternative, testing on `http://<mac-ip>:5173`, has no service worker and no push: phones test HTTPS.
- **The visual viewport** (gap 10's measuring, and the keyboard). `100vh` and even `100dvh` do not shrink for the keyboard on iOS; the browser instead slides the page under it. Sizing the shell from `visualViewport` puts the composer right above the keyboard. The rejected alternative, `position: fixed` composers, fights the list's own scrolling.

## Files to touch

- `web/index.html`: `interactive-widget=resizes-content` in the viewport meta.
- `web/src/lib/viewport.ts` (+ test): `--app-height` from `visualViewport`.
- `web/src/main.tsx`: start it once.
- `web/src/routes/_app.tsx`: `h-(--app-height)`, the side and top insets.
- `web/src/features/messages/components/Composer.tsx`, `features/channels/components/Sidebar.tsx`, the scrolling pages (`PageHeader` pages' `main`): the bottom inset.
- `web/src/styles/globals.css`: the `--app-height` fallback.
- `web/e2e/phone.spec.ts`: the emulated phone checks.
- `CLAUDE.md` (P2's box and the log), `AGENTS.md` §11 (what the phones taught).

## Data model changes

None.

## Requirements

1. The viewport meta has `interactive-widget=resizes-content`.
2. `--app-height` follows `visualViewport.height` (resize and scroll), falls back to `100dvh`, and the shell uses it; on iOS the window is scrolled back to the top when the keyboard shifts it.
3. The composer, the sidebar's bottom row and every scrolling page keep their content above `safe-area-inset-bottom`; the shell keeps it inside the left, right and top insets.
4. Tests: Vitest for `viewport.ts` (a fake `visualViewport` that shrinks and grows); Playwright on an emulated phone for the 16 px rule, no sideways scroll, and the composer inside the visible height when it shrinks.
5. The owner's checklist below, on both phones; whatever fails is fixed here and checked again.

## Safety notes

Nothing runs against the cloud project. The phones use the deployed app with real accounts: the owner tests with their own account and the second person's, with invented messages. Redeploying is the owner's step.

## Speed budgets affected

Budget 1: `viewport.ts` is a few hundred bytes in the entry (`npm run size`). Budget 7: the shell's height changing with the keyboard must not move the list's content (the list stays at the bottom, M2's ResizeObserver).

## Acceptance criteria

P2's Done when, plus the shared checks: 360 and 1280 px, both dictionaries, typecheck, lint, `npm test`, `npm run size`; `npm run e2e`.

## Checks to run

From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build`, `npm run e2e` twice under the disk watchdog.

## Manual test steps

After `npm run deploy` with this task's code. On **both** phones, at https://room.forestmediarecords.com; tell me each item that fails, with the phone.

1. **Install.** iPhone: Safari → Share → Add to Home Screen. Android: Chrome → ⋮ → Install app (or Add to Home screen). Open it from the icon: no address bar, no browser buttons.
2. **Sign in** in the installed app (on an iPhone it is a separate browser: sign in again there).
3. **Notch and home bar.** In a conversation: the header is not under the status bar or notch; the composer is not under the home bar; turn the phone sideways: nothing under the notch.
4. **Keyboard.** Tap the composer: the keyboard opens, the composer sits right above it, the newest message stays visible; type several lines: it grows up to six. Close the keyboard: everything comes back.
5. **No zoom.** Tapping any field (composer, search, sign-in) does not zoom the page.
6. **Long press** a message: its actions open when you lift the finger; no text selection or iOS menu.
7. **Back.** From a conversation, the in-app back arrow and (Android) the back gesture go to the list; back from the list leaves the app or goes to the previous page.
8. **Push.** Settings → Notificaciones en este dispositivo → on (iPhone: only in the installed app). Close the app fully. From the other phone, mention this person (`@username`) in a channel: a notification arrives in their language; tapping it opens that channel.
9. **Voice notes.** Record a note on each phone; it plays on the other, with its bars and length shown before playing.
10. **Camera.** Paperclip → take a photo with the camera → send: it arrives on the other phone, upright.
11. **Language.** Settings → English: every label changes; a mention from the other phone arrives in English.
