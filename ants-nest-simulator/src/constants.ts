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
export const INITIAL_AIR_FRACTION = 0.18;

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
/** Voxels an ant accumulates before it stops digging and heads out to dump.
 *  Large enough that one digging trip carves a long descending tunnel before
 *  the ant turns back — small values make ants scrape only the surface. */
export const CARRY_CAPACITY = 60;
/** Steps a carrier will search for the surface before giving up and dumping in
 *  place (reinforcing a wall). Prevents carriers deadlocking in sealed tunnels. */
export const CARRY_TIMEOUT = 800;

// ─── Digging / geotaxis / trail-following (all local) ─────────────────────────
/** Baseline probability an ant bites *fresh* soil with no pheromone cue. Kept
 *  low so ants rarely start a brand-new pit; almost all digging happens where a
 *  tunnel already exists. This is what makes a few deep tunnels self-organise
 *  instead of 50 ants each scraping their own shallow hole. */
export const DIG_BASE_PROB = 0.04;
/** How strongly local dig-pheromone raises the dig probability — the
 *  autocatalytic term. Large, so an existing dig face is far more attractive to
 *  extend than blank soil is to breach (tunnels lengthen and branch). */
export const DIG_PH_GAIN = 10.0;
/** Dig probability floor when boxed in on three sides (dead-end) so ants push
 *  a tunnel through instead of rattling in a cul-de-sac. */
export const DIG_DEADEND_PROB = 0.5;
/** Downward steering applied to explorers each step — geotaxis from the gravity
 *  vector, not an absolute depth rule. Gentle, so tunnels wander as they sink. */
export const GEOTAXIS_DOWN = 0.06;
/** Upward steering applied to carriers — they climb against gravity to get the
 *  soil out. Also purely the gravity vector. */
export const CARRY_UP_BIAS = 0.12;
/** How strongly explorers turn up the dig-pheromone gradient toward active
 *  faces (trail following). Strong, so ants funnel into existing tunnel mouths
 *  and travel back down to the deep face rather than wandering off to dig anew. */
export const PHEROMONE_ATTRACT = 0.35;
/** Upward probe (px) a carrier uses to recognise "open sky above me" and dump.
 *  Distinguishes the surface from a tunnel ceiling using only local sensing. */
export const SURFACE_SKY_PROBE_PX = 12;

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
 *  mound angle of repose. Lower → steeper piles that settle fast; higher →
 *  flatter but the grains keep avalanching (large active set, slow). */
export const REPOSE_SLIDE_PROB = 0.4;

// ─── Pheromone ────────────────────────────────────────────────────────────────
/** Evaporation factor applied to every pheromone cell each step. Fast enough
 *  that only recently-worked faces stay marked — a sharp gradient toward the
 *  active dig front — instead of the whole excavated region saturating to the
 *  cap and going flat (which erases the signal ants steer by). */
export const PHEROMONE_DECAY = 0.99;
/** Deposited at a dig face each bite — the autocatalytic "dig here" marker that
 *  attracts more diggers, so tunnels lengthen and branch (stigmergy). */
export const PHEROMONE_DEPOSIT_DIG = 0.06;
/** Deposited along a carrier's outbound path — a weaker trail explorers follow
 *  back toward the active dig zone. */
export const PHEROMONE_DEPOSIT_TRAIL = 0.005;
