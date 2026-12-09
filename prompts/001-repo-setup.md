# 001 — Repo and tooling

## Goal

The project becomes a git repository with a `web/` app that starts, builds, type-checks, lints, tests, measures its size and runs one browser test, so every later feature has the same checks to pass.

## Feature

**S1 — Repo and tooling.** Done when: `npm run dev` shows the heading at `http://localhost:5173` with a clean console, and `npm run build`, `npm run typecheck`, `npm run lint` and `npm test` pass.

## Docs read

- `create-vite` 9.4.0, the `template-react-ts` folder unpacked from npm: React 19.3, Vite 8.4, TypeScript 7.0, `@vitejs/plugin-react` 6.3. **It ships oxlint (1.x), not ESLint**, configured in `.oxlintrc.json` with the `react`, `typescript` and `oxc` plugins. **Its `tsconfig.app.json` does not set `strict`.**
- npm peer requirements, checked today: Vitest 5.1 accepts Vite 8 and needs `@types/node` 22 or 24+; jsdom 31 needs Node 24.15+ (Node 24.22 is installed); `@testing-library/jest-dom` 8 needs Vitest 5; `@tailwindcss/vite` 4.3 accepts Vite 8; `size-limit` 14 needs Node 24.5+; `@playwright/test` 1.65 needs Node 20+.
- To read at build time, from the installed packages: Vitest's config entry for Vite 8, oxlint's rule names (`--rules`), size-limit's `gzip` option, Playwright's `channel` option.

## Code inspected

The folder holds only `CLAUDE.md` and `AGENTS.md`. It is not a git repository. Git 2.35.1 is installed with `init.defaultBranch` set to `main`. Google Chrome is installed in `/Applications`.

## Decisions and assumptions

- **oxlint instead of ESLint.** The current template ships it, and `AGENTS.md` says the tool's docs win. It is also much faster, which suits a project that runs lint on every task. `CLAUDE.md` and `AGENTS.md` are updated to say oxlint. Added on top of the template: the `jsx-a11y` plugin and the React hooks dependency rule, if oxlint has them under those names (checked with `--rules`).
- **`"strict": true` set explicitly** in `tsconfig.app.json`, plus `noUncheckedIndexedAccess`, because the spec asks for strict TypeScript and the template no longer says it.
- **The size budget is set up here, not in S3.** Every feature's Done when includes `npm run size`, so S1 needs it. S1 sets the two budgets from `CLAUDE.md` (180 kB of JavaScript, 20 kB of CSS, gzip) on the entry files; S3 still measures the real shell and you confirm budget 1 then. S3's text in `CLAUDE.md` is changed to say so.
- **Playwright uses the installed Google Chrome** (`channel: 'chrome'`), so no browser is downloaded. WebKit, for Safari, is downloaded only when a later feature needs it, and I will ask first.
- **The dev server is pinned to port 5173** (`strictPort`), so it fails loudly instead of moving to 5174, which Auth's redirect list would not know.
- **`@/` points to `src/`** for imports.
- **The heading is the word "FMRoom"**, a name, so S1 has no text to translate. The dictionaries arrive in S3.
- **Git:** `git init`, a first commit on `main` with the two documents and the top `.gitignore`, then the branch `feat/s1-repo-setup` for everything else. Nothing is pushed; there is no remote.
- `src/` gets the folders from `AGENTS.md` section 5 now (`routes/`, `features/`, `components/ui/`, `lib/`, `styles/`), each kept with a `.gitkeep` until a feature fills it.
- No Prettier and no formatter: neither is in the stack. Say so if you want one.

## What this task teaches

- **A size budget is a check.** `size-limit` builds the app and measures the gzip size of the entry JavaScript and CSS against a limit, and the command fails when the limit is passed, like a failing test. The alternative, reading Lighthouse after the fact, finds the problem a feature too late and does not say which import caused it.

## Files to touch

- `.gitignore` (top: `.DS_Store`, `.env*.local`, `node_modules/`)
- `web/` from `npm create vite@latest web -- --template react-ts`, then:
  - `web/package.json` — scripts and dev dependencies
  - `web/vite.config.ts` — React and Tailwind plugins, port, `@/` alias, Vitest settings
  - `web/tsconfig.app.json` — `strict`, `noUncheckedIndexedAccess`, `@/*` path, Vitest types
  - `web/.oxlintrc.json` — plugins and rules
  - `web/.gitignore` — the template's, plus Playwright's output folders
  - `web/.size-limit.json` — the two budgets
  - `web/playwright.config.ts` and `web/e2e/app.spec.ts`
  - `web/index.html` — `lang="es"`, title FMRoom, no template favicon
  - `web/src/main.tsx`, `web/src/App.tsx`, `web/src/App.test.tsx`, `web/src/test/setup.ts`
  - `web/src/styles/globals.css` — `@import "tailwindcss";` only; D1 fills it
  - removed: `App.css`, `index.css`, `assets/`, `public/icons.svg`, `public/favicon.svg`
  - `web/.env.example` — `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, empty
  - `.gitkeep` in `src/routes/`, `src/features/`, `src/components/ui/`, `src/lib/`, `docs/references/`
- `prompts/_template.md` (already written) and this file
- `CLAUDE.md` — oxlint in place of ESLint (stack table, S1); the size budget moved from S3 to S1; the box ticked and the log line
- `AGENTS.md` — oxlint in section 6

## Data model changes

None.

## Requirements

1. `git init` in the project folder. First commit on `main`: `CLAUDE.md`, `AGENTS.md`, `.gitignore`. Then `git switch -c feat/s1-repo-setup`.
2. Create `web/` with the React and TypeScript template. Keep the versions it picks and pin them exactly (`npm pkg` or `--save-exact`), and commit `package-lock.json`.
3. Add Tailwind 4 through `@tailwindcss/vite`. `src/styles/globals.css` holds `@import "tailwindcss";` and is imported once in `main.tsx`.
4. Replace the starter page with `<main><h1>FMRoom</h1></main>`, styled with nothing but Tailwind's base. Remove the template's CSS, images and icons.
5. Set `strict` and `noUncheckedIndexedAccess` in `tsconfig.app.json`. Add the `@/*` path and make Vite resolve it.
6. Vitest with jsdom, React Testing Library, `@testing-library/jest-dom` and `@testing-library/user-event`. A setup file that loads jest-dom's matchers. Tests are `src/**/*.test.{ts,tsx}`. One test: the app shows the heading "FMRoom".
7. oxlint: the template's config, plus `jsx-a11y` and the hooks dependency rule. Lint covers `src/` and `e2e/`.
8. size-limit with `@size-limit/file`: the entry JavaScript at 180 kB and the CSS at 20 kB, both gzip, measured on `dist/`.
9. Playwright with the installed Chrome. Its web server is `npm run dev`, reused if already running. One test: the page at `http://localhost:5173` shows the heading and logs no console error.
10. Scripts in `web/package.json`:
    - `dev` — `vite`
    - `build` — `tsc -b && vite build`
    - `preview` — `vite preview`
    - `typecheck` — `tsc -b`
    - `lint` — `oxlint`
    - `test` — `vitest run`
    - `size` — `npm run build && size-limit`
    - `e2e` — `playwright test`
11. `web/.env.example` with the two `VITE_` names and no values; `.env.local` is ignored by both `.gitignore` files.
12. Update `CLAUDE.md` and `AGENTS.md` as listed above.
13. Commits on the branch, conventional, small: the app from the template; tooling (Tailwind, TypeScript, lint); tests (Vitest, Playwright); size budget; docs.

## Safety notes

- `npm install` downloads packages into `web/node_modules/` only. Nothing is installed on the Mac.
- No browser is downloaded: Playwright uses the Chrome already installed.
- No secrets: `.env.example` has names and no values.

## Speed budgets affected

Budgets 1 and 2 get their check. The starter's real numbers are written into the project log.

## Acceptance criteria

- `npm run dev` shows the heading "FMRoom" at `http://localhost:5173`, with a clean browser console. Checked by the Playwright test and by opening the page.
- `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run size` and `npm run e2e` pass.
- Shared checks: the heading works at 360 px and 1280 px. There is no new user-facing text to translate, and no database yet.

## Checks to run

From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run size`, `npm run e2e`. Then `npm run dev`, with the page opened in Chrome at 360 px and 1280 px.

## Manual test steps

1. `cd web`
2. `npm install`
3. `npm run dev`, then open `http://localhost:5173`: the page shows "FMRoom" and the console in DevTools is empty.
4. In a second terminal, from `web/`: `npm run typecheck && npm run lint && npm test && npm run size && npm run e2e`. Each one passes; `size` prints the two sizes under their limits.
5. `git log --oneline --all` shows the first commit on `main` and the S1 commits on `feat/s1-repo-setup`.

## Changes made during the build

- `lint` runs `oxlint --deny-warnings`: plain `oxlint` exits 0 on warnings, so a warning would have passed the check.
- `index.html` has an empty inline icon (`<link rel="icon" href="data:," />`). Chrome asks for `/favicon.ico` by itself, and its 404 failed the clean-console test. S3 replaces it with the real icons.
- The Playwright test also fails on any response of 400 or more, and checks for sideways scroll at 360 px and 1280 px, with a screenshot of each in `test-results/`.
- `web/.npmrc` sets `save-exact=true`, so later installs pin too.
- The browser tests have their own `tsconfig.e2e.json` with DOM types, because code passed to `page.evaluate` runs in the page. `vite.config.ts` keeps the Node-only config.
