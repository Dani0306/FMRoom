---
name: FMRoom
description: FMR's private working chat, quiet on its grounds, forge black at its shell, colored only where color means something.
colors:
  paper: "#ffffff"
  paper-soft: "#f7f6f3"
  paper-hover: "#efede8"
  paper-pressed: "#e6e3dc"
  paper-line: "#e3e0d9"
  paper-selected: "#ede6fb"
  paper-danger: "#fcebe9"
  forge: "#0b0b0d"
  forge-2: "#131316"
  forge-soft: "#17171b"
  forge-3: "#1b1c20"
  forge-hover: "#26282d"
  forge-pressed: "#303338"
  forge-selected: "#271c42"
  forge-danger: "#2b1512"
  anvil: "#2a2d31"
  steel: "#9a9ea5"
  steel-ink: "#656970"
  steel-line: "#8b8f96"
  steel-line-dark: "#65686d"
  iron: "#ece6da"
  purple: "#6a2fd6"
  purple-dark: "#5a22c2"
  purple-darker: "#4c1aa8"
  purple-light: "#9878ff"
  purple-lighter: "#ab90ff"
  purple-lightest: "#c0abff"
  ember: "#ff5a11"
  ember-ink: "#bc3e01"
  cherry: "#c21e0e"
  cherry-dark: "#a3180b"
  cherry-light: "#f85843"
  cherry-lighter: "#fb7765"
typography:
  heading:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: "1.75rem"
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: "1.5rem"
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
  small:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  caption:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: "1rem"
  mono:
    fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"
    fontSize: "0.875rem"
    lineHeight: "1.25rem"
rounded:
  control: "3px"
  overlay: "6px"
  full: "9999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.purple}"
    textColor: "{colors.paper}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.purple-dark}"
  button-primary-pressed:
    backgroundColor: "{colors.purple-darker}"
  button-primary-sm:
    backgroundColor: "{colors.purple}"
    textColor: "{colors.paper}"
    typography: "{typography.small}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.forge}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.paper-hover}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.forge}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-ghost-hover:
    backgroundColor: "{colors.paper-hover}"
  button-danger:
    backgroundColor: "{colors.cherry}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "44px"
  button-danger-hover:
    backgroundColor: "{colors.cherry-dark}"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.forge}"
    rounded: "{rounded.control}"
    size: "44px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.forge}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "44px"
  badge-count-neutral:
    backgroundColor: "{colors.paper-pressed}"
    textColor: "{colors.forge}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    height: "20px"
  badge-count-attention:
    backgroundColor: "{colors.ember}"
    textColor: "{colors.forge}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    height: "20px"
  badge-label-danger:
    backgroundColor: "{colors.cherry}"
    textColor: "{colors.paper}"
    typography: "{typography.caption}"
    rounded: "{rounded.control}"
    height: "20px"
  mention:
    backgroundColor: "{colors.paper-selected}"
    textColor: "{colors.purple}"
    rounded: "{rounded.control}"
    padding: "0 4px"
  mention-self:
    backgroundColor: "{colors.ember}"
    textColor: "{colors.forge}"
    rounded: "{rounded.control}"
    padding: "0 4px"
  nav-item:
    backgroundColor: "{colors.forge}"
    textColor: "{colors.steel}"
    typography: "{typography.small}"
    rounded: "{rounded.control}"
    padding: "0 8px"
    height: "44px"
  nav-item-current:
    backgroundColor: "{colors.forge-selected}"
    textColor: "{colors.iron}"
  nav-item-hover:
    backgroundColor: "{colors.forge-hover}"
    textColor: "{colors.iron}"
  avatar:
    backgroundColor: "{colors.paper-pressed}"
    textColor: "{colors.forge}"
    rounded: "{rounded.full}"
    size: "40px"
  floating-surface:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.forge}"
    rounded: "{rounded.overlay}"
  tooltip:
    backgroundColor: "{colors.forge}"
    textColor: "{colors.paper}"
    typography: "{typography.small}"
    rounded: "{rounded.control}"
    padding: "4px 8px"
---

# Design System: FMRoom

## Overview

**Creative North Star: "The Forge Shell"**

FMRoom is a quiet working chat whose identity lives in color used strictly as meaning. (Until 035 it also lived in a forge-black sidebar kept black in both themes; the owner asked for one theme everywhere.) Everything else steps back. The grounds are white and warm soft white by day, near-black by night; text is forge black or iron; the device's own typeface does the talking. A person opening it sees at once where they are (a purple tint) and what asks for them (an ember fill), reads, and answers.

The density is that of a tool used many times a day on a phone: 44 px rows and targets, a five-step type ramp, hairline dividers, near-square corners. Depth is almost absent; only what floats (menus, popovers, dialogs, sheets, toasts, tooltips) lifts off the page, with one soft shadow. Motion is short and functional.

FMR's wider identity ("The Forge Floor") supplies the black, iron, ember and cherry; its stencil type, grain and heat gradients are deliberately not part of FMRoom. The rejected default is a grey screen with one accent and no shell identity, and any color spent on decoration.

**Key Characteristics:**
- One theme everywhere: the sidebar is a soft panel in light and forge black in dark (035).
- A color per person behind initials, one of twelve, from their id (035).
- Color as meaning: purple acts and marks where you are, ember asks for you, cherry warns; counts of plain news stay neutral.
- The device's own typeface, five sizes, nothing downloaded.
- Near-square corners: 3 px on controls, 6 px on floating surfaces, round only for avatars and counts.
- Flat at rest; one soft shadow, only for what floats.
- Every text pair at least 4.5:1, every border and focus ring at least 3:1, in both themes, enforced by a test.

## Colors

Two neutral grounds and a black shell, with three hues that each carry exactly one meaning. The owner chose the palette on 2026-12-08; variants exist only where a given color failed contrast in a theme.

Tokens are layered: primitives (the hex values above) feed semantic roles per theme (`--surface`, `--text`, `--action`, `--attention`, `--danger` and their states), which feed Tailwind. Components use only the semantic names. Tailwind's default colors, radii, shadows, text sizes, fonts and easings are removed, so a value outside the system generates no CSS.

### Primary
- **Forge Purple** (purple): buttons, links, the focus ring, the selected row and the active tab: the color that acts and marks where you are. Pressed and hovered deepen to purple-dark and purple-darker on light grounds.
- **Lifted Purple** (purple-light): the same role on dark grounds and inside the shell, where the given purple reads only 2.80:1 on black. Hover and press step lighter (purple-lighter, purple-lightest), with forge-black text on the fill.

### Secondary
- **Ember** (ember): what asks for you: mention counts, your own @mention, live, due today. Always a fill carrying forge-black text, never text on white (3.1:1).
- **Ember Ink** (ember-ink): ember as text on light grounds when a word, not a fill, must carry attention. In dark, the ember itself is the text.

### Tertiary
- **Cherry** (cherry): errors, overdue, delete. Text on cherry is white in light.
- **Hot Cherry** (cherry-light): cherry on dark grounds (the given cherry is 3.26:1 on black), with forge-black text on its fill; cherry-dark and cherry-lighter are the hover steps per theme.

### Neutral
- **Paper** (paper): the light page and raised surfaces.
- **Soft Paper** (paper-soft): light panels.
- **Paper tints** (paper-hover, paper-pressed, paper-selected, paper-danger, paper-line): hover, pressed and skeleton, the purple-tinted selected row, the danger wash, hairline dividers.
- **Forge Black** (forge): text in light; the shell's ground in both themes; the status-bar color.
- **Forge steps** (forge-2, forge-soft, forge-3): in dark, the page, soft panels and raised surfaces, each one visible step apart so a soft panel never merges with the shell.
- **Forge tints** (forge-hover, forge-pressed, forge-selected, forge-danger, anvil): dark hover, pressed and skeleton, the purple-tinted selected row, the danger wash, dividers.
- **Iron** (iron): text on black, the shell's text and the dark theme's text.
- **Steel** (steel / steel-ink): secondary text in dark / in light.
- **Steel lines** (steel-line / steel-line-dark): control borders in light / in dark, at 3:1 or more on every ground they sit on.

### Named Rules
**The Color Is Meaning Rule.** Purple acts or marks the current place; ember asks for you; cherry warns. Nothing is colored for decoration, and a badge is never purple, because a badge never acts.

**The Neutral News Rule.** An unread count is news, not a demand: it is neutral. Only a mention, which is addressed to you, earns ember.

**The Shell Rule.** The sidebar follows the page's theme (035): `--shell` is the soft panel `#F7F6F3` in light, with a divider against the conversation, and forge black in dark, where the page sits one step above it.

**The Name Rule.** In a message, the author's name is bold in `--text`; the body is `--text-message` (`#3A3D44` light, `#C9C4B9` dark), a step softer and still over 10:1.

**The Person Color Rule.** Initials sit on one of twelve pairs (`--avatar-N-bg`, `--avatar-N-ink`): a soft tint and a deep ink in light, a deep tone and a light ink in dark, every ink over 6.6:1. The pair is chosen from the person's id, so a person has the same color everywhere.

**The Measured Pair Rule.** A color enters the system only with its contrast measured: every text pair at least 4.5:1 and every border and focus ring at least 3:1 on every ground in both themes (`web/src/styles/contrast.test.ts`). A failing color gets a lightness-moved variant of the same hue, never a looser threshold.

## Typography

**Body Font:** the device's own (San Francisco, Roboto or Segoe through `system-ui`), with Helvetica Neue and Arial as fallbacks.
**Mono Font:** `ui-monospace`, SF Mono, Menlo, Consolas.

**Character:** the phone's own voice, so the app feels native and downloads nothing. Hierarchy comes from size and weight steps, never from a second family.

### Hierarchy
- **Heading** (600, 22/28): a screen's or a section's name.
- **Title** (600, 18/24): dialog and sheet titles, the conversation header, the large mark.
- **Body** (400, 16/24): messages, inputs, buttons, list rows in menus. Inputs never go below 16 px, so an iPhone does not zoom.
- **Label** (500, 14/20): field labels, tabs; small buttons draw at 14 px.
- **Small** (400, 14/20): sidebar rows, hints, descriptions, errors under fields.
- **Caption** (12/16): timestamps and counts; counts and badges are semibold with tabular figures.

### Named Rules
**The One Voice Rule.** One family, the device's own. No webfont, no display face, no uppercase tracking for labels. The one piece of lettering is the FMRoom wordmark, drawn as outlines (not a font) from Saira Stencil, FMR's own display face; it is used for the name and nothing else.

## Layout

Phones first, designed at 360 px. Under 768 px one pane shows at a time: the shell, then the conversation with a back control. From 768 px (48 rem) the shell sits on the left at 18 rem and the conversation fills the page ground, its composer at the bottom with the purple send button as the one primary action. Members, tasks and settings open as a sheet over the conversation, never as a third column.

Spacing follows a 4 px step: 4, 8 and 12 px inside controls and rows, 16 px for panel padding and between fields, 20 px inside dialogs, 32 px around empty states. Every interactive target is at least 44 px; a control drawn at 36 px keeps a 44 px hit area through an invisible extension. Heights use `dvh`, and the bottom edge respects the safe-area inset.

Component sizes are tokens: control 44 px (36 px small), avatars 24/32/40/64 px, icons 16/20/24 px, dialog 28 rem, sheet 24 rem wide or 85 dvh tall, menu at least 12 rem.

## Elevation & Depth

Flat by default; depth on the page is tonal (soft panels, hover and pressed tints, hairline dividers). One shadow exists, for surfaces that float above the page, and it is retuned per theme rather than reused.

### Shadow Vocabulary
- **Overlay, light** (`box-shadow: 0 10px 28px -8px rgb(11 11 13 / 0.22), 0 2px 6px -1px rgb(11 11 13 / 0.1)`): menus, popovers, dialogs, sheets, toasts, tooltips.
- **Overlay, dark** (`box-shadow: 0 12px 32px -8px rgb(0 0 0 / 0.7), 0 2px 6px -1px rgb(0 0 0 / 0.5)`): the same surfaces in dark, where raised forge-3 also lifts them tonally.

A scrim (forge at 45% in light, black at 60% in dark) dims the page behind a dialog or sheet.

### Named Rules
**The Only What Floats Rule.** A shadow means "this is above the page". Rows, cards, buttons and inputs never carry one.

## Shapes

FMR's near-square corners: 3 px on every control (buttons, inputs, checkboxes, badge labels, mentions, list rows, tooltips, the mark's tile), 6 px on floating surfaces (menus, popovers, dialogs, the top of a bottom sheet), fully round only for avatars, counts, dots, the switch and the sheet's grab handle. Borders are 1 px: steel lines around controls, hairline dividers between regions. The focus ring is one 2 px purple outline offset 2 px, the same everywhere.

Icons are lucide, at one stroke (1.75) and three token sizes.

## Components

### Buttons
Plain and certain: a solid block with a near-square corner.
- **Shape:** 3 px corners; 44 px tall (36 px small, 44 px hit area), 16 px sides (12 px small); medium weight; an optional 16 px leading icon.
- **Primary:** purple fill with white text in light; lifted purple with forge-black text in dark. One per screen.
- **Hover / Pressed:** the fill steps deeper (light) or lighter (dark); color transitions only, 120 ms.
- **Secondary:** page ground with a steel border. **Ghost:** no fill, tinted on hover. **Danger:** cherry fill.
- **Loading:** a spinner replaces the icon, the label stays, the button keeps full strength and blocks presses. **Disabled:** 45% opacity.
- **Icon button:** a 44 px square (36 drawn, 44 hit when small), ghost by default, always with a spoken label.

### Badges and chips
- **Count:** a 20 px pill, caption semibold, tabular figures, "99+" above 99. Neutral for unread, ember with black text for mentions.
- **Label:** a 3 px-cornered tag (Overdue in cherry, Edited neutral).
- **Dot:** 8 px, always with a word for screen readers.
- **Mention:** anyone's @name is a purple-tinted chip in purple text; your own is an ember fill with black text.

### Cards / Containers
- **Corner Style:** 6 px for floating surfaces; panels on the page are flat soft-ground areas separated by hairlines.
- **Background:** raised surface (paper in light, forge-3 in dark), 1 px divider border.
- **Shadow Strategy:** the overlay shadow, only when floating.
- **Internal Padding:** 16 px in sheets, 20 px in dialogs, 4 px around menu rows.

### Inputs / Fields
- **Style:** page ground, 1 px steel border, 3 px corners, 44 px tall, 12 px sides, 16 px text, muted placeholder.
- **Focus:** the border turns purple and the 2 px focus ring appears.
- **Error / Disabled:** a cherry border and a cherry line under the field that names the problem and the way out; disabled at 45%.
- **Field:** label above (14 px, medium), control, then a hint or the error, wired for screen readers.
- **Leading icon:** a field may carry a 16 px muted lucide icon inside its left edge (a person for an email, a lock for a password); the text starts past it. Decorative.
- **Autofill:** a field the browser fills takes the selected tint with the text colour kept, in both themes, never the browser's own blue or yellow.
- **A message about the whole form** is an InlineAlert above it: an icon and one sentence on the soft danger tint, announced at once.
- **Checkbox** (20 px, purple when checked), **radio**, **switch** (40 by 24 px track, purple when on) and **select** share the same border, corner and 44 px row.

### Navigation
- **Sidebar row:** a 44 px row on the shell: a 16 px icon, the name in 14 px, a count at the end.
- **States:** read rows in steel; unread rows in iron and semibold with a neutral count; mentions with an ember count; the current channel on the purple-tinted selected ground; hover lifts to forge-hover. A muted channel shows no count, a bell-off icon, and a quiet dot for mentions.
- **Private channels** carry a lock icon in place of the hash.
- **Tabs:** 44 px, 14 px medium, muted until active; a 2 px purple indicator slides under the active tab by transform.

### Overlays
Dialog, sheet, menu, popover, tooltip and toast wrap Base UI's unstyled parts and share one floating surface. A dialog is for a task that must not be interrupted; a sheet comes from the right on a wide screen and from the bottom on a phone, where it can be swiped away. Menus and popovers fade and scale from their anchor (95% to 100%, 120 ms); dialogs from 97%, 200 ms; toasts rise 8 px and fade, stacking up to three at the bottom. A tooltip is inverted: forge-black with white text in light.

### Mark
FMR's chrome monogram on its forge-black tile (24 or 32 px, 3 px corners) beside the word FMRoom in semibold. The tile is decorative; the name is read.

### FMR's record
FMR's official vinyl logo, at 96 px (the sign-in page, centered above "FMRoom" in heading weight) or 48 px. It is also the app's loading sign: while something loads it turns at 33⅓ rpm (1.8 s a turn, a real record's speed), the one motion allowed to loop, and it stops under reduced motion. While it turns it tells screen readers "Cargando…". Never under 32 px: on black the record vanishes, so small marks use the monogram tile and small loading signs (inside a button) the icon spinner. One loading sign at a time: a button under a turning record is busy without its own spinner.

### Wordmark
"FMROOM" in Saira Stencil (weight 800, width 80, as on forestmr.com), drawn as one SVG path of about 2 kB with the font's own kerning: no font download, the same on every device. It takes the text colour, so it follows both themes, and screen readers read it as "FMRoom". Regenerated with `web/scripts/wordmark/` (the font is under the SIL Open Font License, kept beside the script).

### Sign-in page
One centered column (22 rem) starting in the upper third: the record and the FMROOM wordmark (28 px tall), the page's heading for screen readers only, email and password fields with leading icons, one full-width purple button, and "¿Olvidaste tu contraseña?" small and centered under it. Nothing else.

### Skeleton and empty state
A skeleton is a softly pulsing block shaped like what replaces it, for a first load only; cached content never waits behind one. An empty list is one muted line and at most one action, with no illustration.

## Do's and Don'ts

### Do:
- **Do** build every screen from the semantic roles (`surface`, `text`, `muted`, `action`, `attention`, `danger` and their states) and the components in `web/src/components/ui/`.
- **Do** keep the shell forge black (#0b0b0d) in both themes, as a `data-theme="dark"` island.
- **Do** measure any new color pair in `contrast.test.ts`: 4.5:1 for text, 3:1 for borders and focus rings, on every ground, in both themes.
- **Do** use ember only as a fill with forge-black text, for mentions, live and due today.
- **Do** keep every target at least 44 px and every input at 16 px text.
- **Do** animate only opacity and transform, 120 to 200 ms, with the exponential ease-out `cubic-bezier(0.16, 1, 0.3, 1)`; all motion stops under reduced motion, and cached content never animates in.
- **Do** let a loading indicator loop while something is still happening (the skeleton's opacity pulse, the loading button's spinning icon): the one exception to the 200 ms limit, approved by the owner on 2026-12-08. It still uses only opacity or rotation and stops under reduced motion.
- **Do** pair every color signal with a word or an icon (unread, overdue, failed, muted).

### Don't:
- **Don't** color anything for decoration: no gradients, no tinted illustrations, no purple badges.
- **Don't** make unread counts ember; only what is addressed to you is.
- **Don't** use raw hex or arbitrary values inside components, or reintroduce Tailwind's default palette, radii, shadows or sizes.
- **Don't** put a shadow on anything that does not float.
- **Don't** load a webfont or a second family; FMR's stencil type, grain and heat gradients stay out of FMRoom.
- **Don't** round controls beyond 3 px or floating surfaces beyond 6 px.
- **Don't** use the given purple (#6a2fd6) or cherry (#c21e0e) as text on dark grounds; use their lifted variants.
