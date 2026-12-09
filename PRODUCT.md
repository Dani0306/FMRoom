# Product

<!-- impeccable:product-schema 1 -->

`CLAUDE.md` is the full specification. This file holds only the product truth the design work needs, drawn from it.

## Platform

web

## Users

The people of FMR (Forest Media Récords, a music label in Medellín, Colombia): about 50 at most, invited one by one. Artists, producers, managers and staff, most of them on their phones between sessions, shoots and events, some at a desk. They open the app many times a day to read what changed, answer, send a voice note or a picture, and check what they owe.

Company admins also invite people, assign roles, and remove someone's access at once.

## Product Purpose

A private chat for one team: channels, direct messages, voice notes, pictures and files, replies, tasks with an owner and a due date, search, and notifications. Success is that the team stops scattering work across personal chat apps: the conversation, the files and the tasks live in one place FMR controls, and the app opens instantly.

## Positioning

Built for one label, not sold to many. It is invite-only and owned by FMR, so nothing in it is aimed at strangers: no onboarding funnel, no growth prompts, no marketing. Its edge over the chat apps the team already uses is speed (it opens from the device before the network answers) and the label's own place for work, with tasks next to the conversation they came from.

## Operating Context

- Phones first, often outdoors in daylight or in dark studios at night; desktops second. Installed to the home screen as an app.
- Spanish is the default language, English the second; people switch per device.
- Unreliable connections are normal: the app must show what it already has and send later.
- Push notifications, @mentions and muting decide what interrupts someone.

## Capabilities and Constraints

- Accounts: invite-only sign-up, email and password, a chosen username, password recovery, a company admin role, removal that cuts access at once.
- Channels: public and private, roles per channel (admin, member), browse and join, add members.
- Messaging: channel and direct messages, voice notes, pictures and files, one-level replies, edit and delete.
- Organized: tasks (owner, due date, status To do / In progress / Done), search across messages and files, unread markers, @mentions, notification levels.
- Speed budgets are requirements (see `CLAUDE.md`): cached content paints first, nothing on screen is skippable.
- Every word on screen exists in Spanish and English.

## Brand Commitments

- Name: **FMRoom**.
- FMR's mark: a vinyl record with a chrome monogram (a horse's head and roots), at `/Users/danielc/dev/forestmr/public/brand/logo.png`. The app icon is the monogram cut from the record's center on forge black.
- Colors chosen by the owner on 2026-12-08: white `#FFFFFF` and soft `#F7F6F3` for backgrounds; purple `#6A2FD6` for buttons and links; forge black `#0B0B0D` (FMR) for text and the sidebar; iron `#ECE6DA` (FMR) for text on black; ember `#FF5A11` (FMR) for mentions, live and due today; cherry `#C21E0E` (FMR) for errors, overdue and delete.
- Light and dark themes, following the device, with a switch in Settings.
- FMR's wider identity ("The Forge Floor", `forestmr/DESIGN.md`) is the source of the black, iron, ember and cherry; its stencil type, grain and heat gradients are not part of FMRoom.

## Evidence on Hand

- The logo files named above. No screenshots, testimonials or usage data exist; none should be invented.
- Test people and messages are invented and labeled as such (`supabase/seed.sql`).

## Product Principles

1. **Open instantly.** What the device already has is shown at once; the network only refreshes it.
2. **Nothing skippable.** Every element on screen is needed to read, write or act. No tours, tips, illustrations or filler.
3. **Color is meaning.** Purple acts, ember asks for attention, cherry warns; nothing else is colored for decoration.
4. **Private by default.** Only invited people get in, and the database, not the screen, decides what each person sees.
5. **One hand, any light.** Every action works with a thumb on a 360 px phone, in sunlight and in a dark studio.

## Accessibility & Inclusion

Text contrast at least 4.5:1 and control borders and focus rings at least 3:1 in both themes; touch targets at least 44 px; every action reachable by mouse, keyboard and touch; status never shown by color alone; motion off under reduced motion.
