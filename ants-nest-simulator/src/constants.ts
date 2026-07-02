// ─── World size (pixels) ──────────────────────────────────────────────────────
export const WIDTH = 400;
export const HEIGHT = 400;

/**
 * Coarse voxel size, in pixels. The world is stored as a 2D grid of logical
 * voxels; rendering stays pixel-fine. Pure resolution dial — must divide WIDTH
 * and HEIGHT. Body-scale constants below are pixel-anchored, so changing this
 * only changes how *grainy* the substrate feels, never the ant's scale.
 */
export const ALLOWED_VOXEL_SIZES = [2, 4] as const;
export const VOXEL_SIZE_STORAGE_KEY = 'antSim.voxelSize';
const DEFAULT_VOXEL_SIZE = 2;

function loadInitialVoxelSize(): number {
  try {
    const stored = (globalThis as { localStorage?: Storage }).localStorage?.getItem(
      VOXEL_SIZE_STORAGE_KEY,
    );
    const n = stored ? parseInt(stored, 10) : NaN;
    if ((ALLOWED_VOXEL_SIZES as readonly number[]).includes(n)) return n;
  } catch {
    // localStorage unavailable (e.g., Node test runner) — fall through to default
  }
  return DEFAULT_VOXEL_SIZE;
}

export const VOXEL_SIZE = loadInitialVoxelSize();
export const GRID_WIDTH = WIDTH / VOXEL_SIZE;
export const GRID_HEIGHT = HEIGHT / VOXEL_SIZE;

// ─── Cell states ──────────────────────────────────────────────────────────────
// A single soil type only. There is no "protected" zone and no absolute
// ground/surface constant baked into behaviour: the surface is wherever the
// AIR/SOIL boundary happens to be, and it emerges/moves via the gravity CA.
export const AIR = 0;
export const SOIL = 1; // stable, load-bearing substrate (original + settled deposits)
export const GRAIN = 2; // loose grain in flight; falls/settles under the gravity CA

/**
 * Initial fill: the top `INITIAL_AIR_FRACTION` of the world starts as AIR, the
 * rest as SOIL. **Used only by `initSimulation()`** to seed the starting state.
 * No behaviour rule may reference it — ants and grains must decide everything
 * from local sensing, so that "surface" and "mound" remain emergent.
 */
export const INITIAL_AIR_FRACTION = 0.12;

// ─── Ant body-scale constants (pixels, independent of VOXEL_SIZE) ─────────────
/** Base walking speed, px/step. */
export const ANT_SPEED = 0.7;
/** How far ahead the front/left/right cell sensors reach, in pixels. */
export const SENSOR_DIST_PX = 6;
/** How far in front of the ant a dig bite is centered, in pixels. */
export const DIG_REACH_PX = 3.0;
/** Radius of one dig "bite", in pixels (≈ant mandible span). A radius (not a
 *  single cell) is deliberate: a wider bite keeps tunnels from pinching to a
 *  single-voxel thread and avoids the "parallel ants carve a bowl" artefact. */
export const DIG_RADIUS_PX = 2.2;
/** Radius of one deposited grain, in pixels. */
export const DROP_GRAIN_RADIUS_PX = 1.5;
/** Below this voxel size, debug grid-boundary lines are skipped (too dense). */
export const MIN_VOXEL_SIZE_FOR_GRID_LINES = 3;

// ─── Ant carrying capacity ────────────────────────────────────────────────────
/** Voxels an ant accumulates before it stops digging and heads out to dump. */
export const CARRY_CAPACITY = 12;

// ─── Local sensing thresholds (NOT absolute coordinates) ──────────────────────
/** Air fraction within the local sample disc above which an ant treats the
 *  space as "already open" and stops widening it. Bounds chamber size without
 *  any absolute position rule — it is pure local density sensing. */
export const OPEN_SPACE_AIR_FRACTION = 0.7;
/** Radius (px) of the local openness sample disc. */
export const OPEN_SPACE_SAMPLE_RADIUS_PX = 10;

// ─── Gravity / cohesion cellular automaton ────────────────────────────────────
/**
 * A SOIL cell collapses into a GRAIN (and starts falling) when its number of
 * solid (SOIL|GRAIN) neighbours in the 8-neighbourhood is at most this value.
 * Kept deliberately low so only genuinely undercut / floating soil caves in;
 * intact tunnel roofs (which keep several solid neighbours) stay up. This is
 * the safety net against floating soil, and the knob for how dramatic cave-ins
 * get — raise it for more collapse, lower it for a more rigid substrate.
 */
export const COHESION_MAX_ISOLATION = 1;
/** Probability a resting grain slides diagonally when blocked below — sets the
 *  mound angle of repose. Lower → steeper piles, higher → flatter spread. */
export const REPOSE_SLIDE_PROB = 0.5;

// ─── Pheromone ────────────────────────────────────────────────────────────────
/** Evaporation factor applied to every pheromone cell each step. */
export const PHEROMONE_DECAY = 0.997;
/** Deposited at a dig face each bite — the autocatalytic "dig here" marker that
 *  attracts more diggers, so tunnels lengthen and branch (stigmergy). */
export const PHEROMONE_DEPOSIT_DIG = 0.02;
/** Deposited along a carrier's outbound path — a weaker trail explorers follow
 *  back toward the active dig zone. */
export const PHEROMONE_DEPOSIT_TRAIL = 0.005;
