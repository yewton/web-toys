# Ant Nest Simulator

A 2D cross-section of an ant colony that digs itself. Each ant follows only
local rules — it can sense the few cells around it and a pheromone field, and it
feels gravity — yet a branching tunnel network and a surface mound emerge with no
top-level planner. Soil obeys a falling-sand physics, so the surface, the mound
and cave-ins are all consequences of the same simple rules rather than special
cases coded by hand.

## The idea

The whole simulator is built on one constraint: **an ant never uses an absolute
coordinate.** There is no "ground level" or "protected layer" it looks up. What
would normally be hard-coded emerges instead:

- **The surface** is just wherever the air/soil boundary happens to sit.
- **Entrances** appear because ants dig into the substrate from the top.
- **The mound** is the pile that forms when carried soil is dropped and the
  falling-sand physics lets it settle at its angle of repose.
- **Chamber size and cave-ins** come from soil cohesion, not a size limit.

The only global quantity an ant uses is the gravity vector — and that is a
physical force (which way is down), not a position.

## UI

| Control | Description |
|---|---|
| Ant Count | 0–200 ants. |
| Simulation Speed | 1×–20× physics steps per frame. |
| Flatten Soil (Reset) | Rebuild the world from its initial state. |
| View Mode | `Normal` (ant-farm view) / `Internal` (cell states + pheromone + sensors) / `Overlay` (both). |
| Voxel Size | `Fine (2px)` smoother · `Coarse (4px)` blockier. Stored in localStorage; changing it reloads. |

Click an ant to highlight and follow it. Append `?seed=<n>` to the URL for a
deterministic run.

## How it works

### The world

A single 2D voxel grid, `WIDTH × HEIGHT` pixels at `VOXEL_SIZE`-pixel resolution.
Each cell is one of three states:

| State | Meaning |
|---|---|
| `AIR` | Empty — ants and grains move through it. |
| `SOIL` | Stable, load-bearing substrate (original ground and settled deposits). |
| `GRAIN` | A loose grain in flight, subject to the gravity automaton. |

The world starts as air on top and soil below. That fill line is used **only** to
seed the initial state — no behaviour rule ever reads it, which is what keeps the
surface emergent.

### Gravity + cohesion (the cellular automaton)

Soil physics is a cellular automaton driven by an *active set*: a cell is only
processed when it or a neighbour just changed, so a settled nest costs nothing
per frame. Each processed cell applies one of two local rules:

- **Falling** — a `GRAIN` with air below drops; if blocked below but open on a
  diagonal it slides (giving mounds their angle of repose); otherwise it settles
  into stable `SOIL`.
- **Cohesion cave-in** — a `SOIL` cell with almost no solid neighbours (undercut
  or floating) collapses back into a `GRAIN` and falls. This one rule stands in
  for floating-soil cleanup and keeps overhangs from persisting.

Soil is never created or destroyed, only moved: `soilCount + Σ(what ants carry)`
is invariant. The regression tests assert this to the voxel.

### The ant

Every ant senses only the cells a short reach ahead (front / left / right) plus
the local pheromone, and runs one of two modes:

- **Exploring** — wander, follow walls (thigmotaxis, which keeps tunnels
  tube-shaped), drift downward (geotaxis), and steer up the dig-pheromone
  gradient. When soil is in front, bite it with a probability that is low on
  fresh soil but rises sharply with local dig-pheromone. Because every bite
  marks the dig face with pheromone, digging is **autocatalytic**: a few tunnels
  attract more diggers and lengthen and branch, instead of 50 ants each scraping
  a shallow pit (stigmergy).
- **Carrying** — once full, the ant climbs against gravity to the surface and
  drops its load as loose grains, which the automaton piles into the mound. It
  stops climbing the moment its head reaches open air, so it can't jam against
  the mound and pile it to the ceiling.

Chamber width is bounded by a purely local rule: an ant will not dig into a spot
whose surrounding air fraction is already high, so open space stops being
widened — a size limit with no coordinate in it.

### Rendering

`Normal` view is an ant-farm cross-section: a pre-rendered backdrop (sky above,
dark excavated earth below) shows through wherever soil has been dug away, so
tunnels read as tunnels. The soil itself is a binary mask composited with an
earthy y-gradient and lightly blurred, so original substrate, tunnel fill and
mound all take one seamless depth-tint. `Internal` view colours each cell by its
state and overlays the pheromone field and each ant's sensors.

## Module structure

```
src/
├── constants.ts   world size, cell states, VOXEL_SIZE, body-scale + tuning constants
├── rng.ts         seeded RNG (mulberry32); setSeed(n) makes a run reproducible
├── state.ts       singleton state: grid, pheromone, canvases, ants, sliders
├── grid.ts        cell access, dig/drop, the gravity+cohesion automaton, mask, pheromone
├── metrics.ts     structural metrics read from the grid (used by tests + debug)
├── Ant.ts         local ant rules (explore / dig / carry / deposit) and rendering
├── debugView.ts   Internal/Overlay view: cell states, pheromone heatmap, sensors
├── simulation.ts  init, render loop, backdrop + composite rendering
└── main.ts        entry point, UI wiring, ?seed, test hooks on window
```

## Tests

Unit tests (`src/__tests__/`, run with `npm test`) cover the automaton
(falling, angle-of-repose spread, cave-in, mass conservation), grid I/O, the
deposit budget, metrics, and RNG determinism.

Three Playwright visual tests live in `tests/` (run with `npm run test:visual`);
all are deterministic on a fixed seed and driven by `__antSimAdvance` /
`__antSimMetrics` exposed on `window`:

| Test | Purpose |
|---|---|
| `ant-nest-visual` | Acceptance on one seed: soil conserved, tunnels + connected cavity + mound. |
| `ant-nest-regression` | Seeds 42/1/7: exact soil conservation, no collapse, structure present. Dumps metrics to `tests/results/`. |
| `ant-nest-evolution` | Time-series screenshots for human review (`APPROACH_LABEL`, `SEED`). |

## References

The behaviour is grounded in the self-organization literature on social insects
and in granular-material physics:

- Grassé, P.-P. (1959). *La reconstruction du nid et les coordinations
  interindividuelles chez Bellicositermes natalensis et Cubitermes sp.* — origin
  of **stigmergy** (coordination through traces left in the environment).
- Deneubourg, J.-L., Goss, S., Franks, N., et al. (1991). *The dynamics of
  collective sorting: robot-like ants and ant-like robots* — density-dependent
  pick-up/drop rules, the basis of the pheromone-driven digging here.
- Buhl, J., Gautrais, J., Deneubourg, J.-L., Theraulaz, G. (2004–2005).
  *Nest excavation / self-organized digging activity in ants* — autocatalytic,
  pheromone-marked tunnel growth.
- Theraulaz, G., Bonabeau, E. (1999). *A brief history of stigmergy.* Artificial
  Life — self-organized construction in social insects.
- Falling-sand cellular automata and the **angle of repose** of granular
  material — the model used here for soil settling and mound formation.
