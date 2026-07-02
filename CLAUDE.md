# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Tech stack

- **Vite** — dev server + bundler (`npm run dev` → `http://localhost:5173`)
- **TypeScript** — strict mode, `moduleResolution: bundler`
- **Tailwind CSS** — utility-first CSS (used by `ants-nest-simulator/`)
- No UI framework (pure Canvas apps)

## Structure

| Path | Description |
|---|---|
| `index.html` | Landing page listing all apps |
| `solitaire-cascade/` | Klondike Solitaire Victory Cascade |
| `ants-nest-simulator/` | Ant Nest Simulator (pheromone-driven ant nest simulator) |

## Commands

```bash
npm run dev       # dev server with HMR (all apps served)
npm run build     # tsc --noEmit + vite build → dist/
npm run preview   # serve dist/ locally
npm run typecheck # tsc --noEmit only
npm test          # run Vitest unit tests
npm test -- --coverage              # with coverage report
npx vitest run <pattern>            # run a single test file
npm audit         # vulnerability check (expect 0 vulnerabilities)
npm run test:visual  # visual E2E test (Playwright + Claude image evaluation)
```

CI runs in this order: `npm audit` → `typecheck` → `npm test --coverage` → `build`.

## CI / Supply chain

- **`.github/workflows/ci.yml`** — runs `npm ci → npm audit --audit-level=high → typecheck → test --coverage → build` on every push and PR
- **`.github/workflows/deploy.yml`** — deploys `dist/` to GitHub Pages on push to main
- **`.github/dependabot.yml`** — weekly automated updates for both npm packages and GitHub Actions
- **Actions pinned to commit SHAs** — prevents tag-mutation attacks; Dependabot keeps the SHAs up to date
- **`npm ci`** — enforces `package-lock.json` strictly
- **Exact versions in `package.json`** (no `^`) — `.npmrc` sets `save-exact=true`
- **`npm audit --audit-level=high`** — CI fails on high+ severity only

## Adding a new app

1. Create `<app-name>/index.html` and `<app-name>/src/main.ts`
2. Add the entry to `vite.config.ts` `rollupOptions.input`
3. Add a card to the root `index.html`
4. If the app uses Tailwind, add its HTML/src paths to `tailwind.config.ts` content list
5. Add the app's `src/` to `tsconfig.json` `include`

## App internals

### ants-nest-simulator

A **2D** cross-section (single layer — no z/DEPTH). Structure is emergent from
local rules + a gravity CA; there are deliberately **no absolute-coordinate
rules** (no `GROUND_LEVEL`/`PROTECTED_DEPTH`/mound-height behaviour). Cross-file
facts worth knowing:

- **Cell states** (`grid.ts`): `AIR=0`, `SOIL=1` (stable substrate + settled deposits), `GRAIN=2` (loose, falling). No protected type. Grid is a flat `Uint8Array` (`vy*GRID_WIDTH+vx`); public API takes **pixel** coords.
- **Gravity/cohesion automaton** lives in `grid.ts`, driven by an *active set*: only cells that (or whose neighbour) changed are processed, so a settled nest is free per frame. `stepGravity()` runs each physics step.
- **Mass conservation is an invariant**: `digCircle` removes N and the ant's `carryAmount += N`; `dropGrains(..., maxCells)` places at most the ant's carry so it can never create soil. `soilCount + Σ carryAmount` is constant — the regression tests assert this exactly, so any change that breaks it will fail there.
- **Mask repaint is deferred** (`grid.ts`): dig/drop/CA only widen a dirty rect; `flushMask()` repaints the soil-mask canvas **once per rendered frame** (called from `renderNormal`). Repainting per bite instead is ~37× slower when advancing many steps between renders — do not move canvas work back into the mutators.
- **Determinism**: all randomness goes through `rng.ts` (never `Math.random`). `?seed=<n>` / `__antSimSetSeed(n)` fix the stream. `main.ts` also exposes `__antSimAdvance`, `__antSimState`, `__antSimMetrics` on `window` for the Playwright tests — removing these breaks the visual suite.
- **Rendering** (`simulation.ts` / `Normal` view): a static backdrop (sky / dark earth) is drawn first; the soil mask × earthy y-gradient composite is drawn over it, so dug-away cells show the dark earth as tunnels. `debugView.ts` colours cells by state + pheromone + sensors.

`VOXEL_SIZE` is a pure resolution dial (allowed `2`, `4`; default `2`). Body-scale constants in `constants.ts` are pixel-anchored (describe the ant, not the grid). The UI selector writes `localStorage` (`antSim.voxelSize`) and reloads so `constants.ts` re-reads it.

### solitaire-cascade

- **3-layer canvas**: `gameCanvas` (green background + cards), `blurCanvas` (trails/reflex glow), `particleCanvas` (particles) stacked on top of each other.
- **Object pools**: `cardPool` / `particlePool` reuse instances to suppress GC. Returns to pool when `Card.active = false`.
- **Module singletons**: `config.ts` (layout dimensions, updated on resize), `effectState.ts` (visual effect on/off and particle limit calculation).
- **Auto mode**: automatically replays a 4-suit deck each time all cards have exited.

## Unit tests

Tests live in `src/__tests__/*.test.ts` inside each app directory. The test environment is `node` (no DOM).

**Canvas mock pattern** — functions that call `CanvasRenderingContext2D` methods are tested either by leaving `state.soilCtx = null` (the soil-mask sync is then a no-op, so `grid.ts` runs pure-data in node) or by passing a mock ctx directly to `draw()`:

```ts
function makeCanvasCtx(): CanvasRenderingContext2D {
  return { save: () => {}, restore: () => {}, beginPath: () => {}, arc: () => {}, fill: () => {},
           clearRect: () => {}, fillStyle: '', globalCompositeOperation: 'source-over' } as unknown as CanvasRenderingContext2D;
}
```

**`textures.ts` is excluded from coverage** (`vite.config.ts` → `coverage.exclude`) because it calls `document.createElement('canvas')` at runtime and cannot be exercised in the node environment.

## Visual E2E Tests (ants-nest-simulator)

Three Playwright tests live in `tests/`. All are **deterministic** (fixed seed
via `?seed=`) and **metric-based** — the old flaky LLM PASS/FAIL gate is gone.
Each stops the rAF loop (`simulationSpeed = 0`) and steps only via
`__antSimAdvance`, so the seed reproduces:

| Test file | Purpose |
|---|---|
| `ant-nest-visual.spec.ts` | Acceptance (seed 42): soil conserved, tunnels + connected cavity + mound; saves a screenshot |
| `ant-nest-regression.spec.ts` | Seeds 42/1/7: **exact soil conservation** + no-collapse + structure present; dumps metrics to `tests/results/` |
| `ant-nest-evolution.spec.ts` | Time-series screenshots for human review (`APPROACH_LABEL`, `SEED`) |

- Port defaults to **5173**; set `PORT=5174` to reuse a running dev server
- Screenshots are saved to `tests/screenshots/` (in `.gitignore`)
- `__antSimAdvance(n)`, `__antSimState`, `__antSimMetrics()`, `__antSimSetSeed(n)` are exposed on `window` by `main.ts` for test use

### Mandatory pre-PR check (ants-nest-simulator changes)

These tests are **not** run in CI. Whenever a change touches `ants-nest-simulator/` or `tests/ant-nest-*`, run them locally before opening a PR and complete the VRT checklist in `.github/pull_request_template.md`. The checklist there is the single source of truth — do not duplicate it; just satisfy it.

The `.claude/settings.json` PreToolUse hook prints a reminder when `gh pr create` is invoked on a branch with ants-nest-simulator changes.

## Creating pull requests

**Before running `gh pr create`**, you must:

1. Read `.github/pull_request_template.md` with the Read tool.
2. Fill every applicable section in **English**, following the template structure exactly.
3. For ants-nest-simulator changes, complete the VRT checklist (check off each item you have actually run).

The PreToolUse hook `.claude/hooks/pr-template-check.sh` enforces these rules mechanically and will **block** `gh pr create` if:

- The body is missing a `## Summary` section, or
- The body contains Japanese characters.
