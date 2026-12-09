---
version: 1
slug: "web-src-styles-globals-css"
primary_target: "web/src/styles/globals.css"
related_targets: ["web/src/features/design-system/Showcase.tsx"]
---

# Design system (D1): /design-system and every working screen built from it

Scope: the token system, the base components and their review page. Visitor mode: Operate (the people of FMR doing their work, many times a day, mostly on phones).

## Direction contract

THESIS: A quiet working chat whose only brand moves are FMR's forge-black shell, kept in both themes, and color used strictly as meaning. It refuses the category default of a grey screen with one accent and no shell identity, and any color used for decoration.

OWN-WORLD: Light: white #FFFFFF ground, soft #F7F6F3 panels, forge-black #0B0B0D text. Dark: the page one step above forge (#131316). In both, the sidebar is the forge-black shell, a data-theme="dark" island with iron #ECE6DA text. Purple #6A2FD6 (dark #9878FF) acts and marks where you are; ember #FF5A11 fills what asks for you (mention counts, your own @mention), black text on it; cherry #C21E0E (dark #F85843) warns. Unread counts are neutral. 3 px corners on controls, 6 px on floating surfaces, one soft offset shadow only for what floats, hairline dividers, the device's own typeface, lucide icons at one stroke.

STORY: Someone opens FMRoom, sees at once which channel they are in (purple tint) and what needs them (ember), reads, and answers without hunting for anything.

FIRST VIEWPORT: On a phone, the shell alone: FMR's monogram tile and FMRoom at the top, 44 px channel rows, search, tasks and settings at the foot. From 768 px, the shell at 18 rem on the left and the conversation on the page ground, its composer at the bottom and the purple send button as the one primary action.

FORM: Pinned by the owner, not rolled (position 1 of 1). The owner's words, 2026-12-08: "Background White #FFFFFF, soft #F7F6F3 (your wish) · Buttons and links Purple #6A2FD6 (your wish) · Text and sidebar Black #0B0B0D (FMR) · Text on black Iron white #ECE6DA (FMR) · Mentions, live, due today Ember #FF5A11 (FMR) · Errors, overdue, delete Cherry #C21E0E (FMR)"; light and dark following the device; the device's own font. seed: none (world pinned by the owner; no roll ran). The owner accepted this as a deviation from the contract format on 2026-12-08, choosing "Accept the deviation" when asked whether to accept `seed: none (world pinned by the owner; no roll ran)` or run the roll only to record a reference.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Authored motion for the Sheet and Toast entrances (the finish review's ceiling note); not required for an Operate surface.
- Loading loops: allowed by the owner on 2026-12-08 ("Allow loading loops"). Transitions stay at 200 ms at most; an indicator showing that something is still happening (the skeleton pulse, the loading-button spinner) may loop until done, using opacity or rotation only, and stops under reduced motion.
