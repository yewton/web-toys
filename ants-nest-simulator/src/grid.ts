import {
  HEIGHT,
  GRID_WIDTH,
  GRID_HEIGHT,
  VOXEL_SIZE,
  AIR,
  SOIL,
  GRAIN,
  INITIAL_AIR_FRACTION,
  COHESION_MAX_ISOLATION,
  REPOSE_SLIDE_PROB,
  PHEROMONE_DECAY,
} from './constants';
import { state } from './state';
import { rng } from './rng';

/**
 * The world is a flat 2D voxel grid (row-major, `vy * GRID_WIDTH + vx`) with
 * three cell states: AIR / SOIL / GRAIN (see constants). All public read/write
 * helpers take **pixel** coordinates; the voxel conversion happens here.
 *
 * Physics is a gravity + cohesion cellular automaton driven by an *active set*
 * (dirty list): a cell is enqueued whenever it or a neighbour changes, and the
 * automaton only visits enqueued cells. At rest the active set is empty and
 * `stepGravity()` is a no-op, so a settled nest costs nothing per frame.
 *
 * Rendering model: `soilCanvas` is a binary opaque-white *mask* (white = solid,
 * transparent = air). Colour is applied at render time by compositing the mask
 * with a shared y-gradient, so original substrate, tunnel fill and surface
 * mounds all take the same depth-tint and blend seamlessly.
 */

// ─── Active-set physics driver ────────────────────────────────────────────────
let _active = new Set<number>();

// Region of the soil mask that has diverged from the grid since the last flush.
// Grid mutations (dig/drop/CA) only widen this rect; the actual canvas redraw is
// deferred to `flushMask()`, called once per rendered frame. Without this, every
// bite would repaint the canvas mid-simulation — the dominant cost when advancing
// thousands of steps between renders.
let _maskDirty: ChangedRect;

interface ChangedRect {
  minVx: number;
  maxVx: number;
  minVy: number;
  maxVy: number;
}
function newChangedRect(): ChangedRect {
  return { minVx: GRID_WIDTH, maxVx: -1, minVy: GRID_HEIGHT, maxVy: -1 };
}
function widen(rect: ChangedRect, vx: number, vy: number): void {
  if (vx < rect.minVx) rect.minVx = vx;
  if (vx > rect.maxVx) rect.maxVx = vx;
  if (vy < rect.minVy) rect.minVy = vy;
  if (vy > rect.maxVy) rect.maxVy = vy;
}

function markActive(vx: number, vy: number): void {
  if (vx < 0 || vx >= GRID_WIDTH || vy < 0 || vy >= GRID_HEIGHT) return;
  _active.add(vy * GRID_WIDTH + vx);
}
/** Enqueue a cell and its 8 neighbours (grains above may now fall, soil beside
 *  a new void may now collapse). Over-inclusive on purpose — the set dedups. */
function markAround(vx: number, vy: number): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) markActive(vx + dx, vy + dy);
  }
}

// ─── Cell access (voxel + pixel) ──────────────────────────────────────────────
/**
 * Cell state at voxel (vx, vy). Out of bounds above the world is AIR; out of
 * bounds to the sides or below is treated as SOIL (a solid wall/floor), so
 * grains rest on the floor and ants bounce off the edges.
 */
export function cellAtVoxel(vx: number, vy: number): number {
  if (vy < 0) return AIR;
  if (vx < 0 || vx >= GRID_WIDTH || vy >= GRID_HEIGHT) return SOIL;
  return state.grid[vy * GRID_WIDTH + vx];
}

/** Cell state at pixel (x, y). Same bounds semantics as `cellAtVoxel`. */
export function cellAt(x: number, y: number): number {
  return cellAtVoxel(Math.floor(x / VOXEL_SIZE), Math.floor(y / VOXEL_SIZE));
}

/** True when the cell blocks movement / digging (SOIL or GRAIN). */
export function isSolid(x: number, y: number): boolean {
  return cellAt(x, y) !== AIR;
}

// ─── Initialisation ───────────────────────────────────────────────────────────
/** Allocate and seed the grid: top `INITIAL_AIR_FRACTION` AIR, rest SOIL. */
export function resetGrid(): void {
  state.grid = new Uint8Array(GRID_WIDTH * GRID_HEIGHT);
  state.pheromone = new Float32Array(GRID_WIDTH * GRID_HEIGHT);
  _active = new Set<number>();
  _maskDirty = newChangedRect();

  const airRows = Math.round(GRID_HEIGHT * INITIAL_AIR_FRACTION);
  for (let vy = airRows; vy < GRID_HEIGHT; vy++) {
    const row = vy * GRID_WIDTH;
    for (let vx = 0; vx < GRID_WIDTH; vx++) state.grid[row + vx] = SOIL;
  }
}

// ─── Circle rasterisation ─────────────────────────────────────────────────────
/**
 * Visit the voxel rect intersecting a pixel-space circle (cx, cy, r). `test`
 * returns true when it actually changed the voxel; returns the changed count
 * and widens `out` to the changed bounding box.
 */
function applyToVoxelCircle(
  cx: number,
  cy: number,
  radius: number,
  test: (vx: number, vy: number) => boolean,
  out: ChangedRect,
): number {
  const minVx = Math.max(0, Math.floor((cx - radius) / VOXEL_SIZE));
  const maxVx = Math.min(GRID_WIDTH - 1, Math.floor((cx + radius) / VOXEL_SIZE));
  const minVy = Math.max(0, Math.floor((cy - radius) / VOXEL_SIZE));
  const maxVy = Math.min(GRID_HEIGHT - 1, Math.floor((cy + radius) / VOXEL_SIZE));
  const r2 = radius * radius;

  let changed = 0;
  for (let vy = minVy; vy <= maxVy; vy++) {
    const rectMinY = vy * VOXEL_SIZE;
    const rectMaxY = rectMinY + VOXEL_SIZE;
    for (let vx = minVx; vx <= maxVx; vx++) {
      const rectMinX = vx * VOXEL_SIZE;
      const rectMaxX = rectMinX + VOXEL_SIZE;
      const closestX = cx < rectMinX ? rectMinX : cx > rectMaxX ? rectMaxX : cx;
      const closestY = cy < rectMinY ? rectMinY : cy > rectMaxY ? rectMaxY : cy;
      const dx = closestX - cx;
      const dy = closestY - cy;
      if (dx * dx + dy * dy <= r2 && test(vx, vy)) {
        changed++;
        widen(out, vx, vy);
      }
    }
  }
  return changed;
}

// ─── Dig / drop ───────────────────────────────────────────────────────────────
/** Excavate solid cells (SOIL|GRAIN → AIR) in a pixel circle. Returns count. */
export function digCircle(cx: number, cy: number, radius: number): number {
  const changed = newChangedRect();
  const dug = applyToVoxelCircle(cx, cy, radius, (vx, vy) => {
    const i = vy * GRID_WIDTH + vx;
    if (state.grid[i] !== AIR) {
      state.grid[i] = AIR;
      markAround(vx, vy);
      return true;
    }
    return false;
  }, changed);
  if (dug > 0) widenMaskDirty(changed);
  return dug;
}

/**
 * Deposit loose grains (AIR → GRAIN) in a pixel circle, up to `maxCells` of
 * them. Returns the count placed. The cap is what keeps deposition volume-
 * conserving: an ant passes its remaining carry as the budget so it can never
 * place more soil than it is holding.
 */
export function dropGrains(cx: number, cy: number, radius: number, maxCells = Infinity): number {
  if (maxCells <= 0) return 0;
  let budget = maxCells;
  const changed = newChangedRect();
  const placed = applyToVoxelCircle(cx, cy, radius, (vx, vy) => {
    if (budget <= 0) return false;
    const i = vy * GRID_WIDTH + vx;
    if (state.grid[i] === AIR) {
      state.grid[i] = GRAIN;
      markAround(vx, vy);
      budget--;
      return true;
    }
    return false;
  }, changed);
  if (placed > 0) widenMaskDirty(changed);
  return placed;
}

// ─── Gravity + cohesion CA ────────────────────────────────────────────────────
/** Count solid (SOIL|GRAIN) cells among the 8 neighbours of (vx, vy). */
function solidNeighbours(vx: number, vy: number): number {
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (cellAtVoxel(vx + dx, vy + dy) !== AIR) n++;
    }
  }
  return n;
}

/**
 * Advance the gravity/cohesion automaton by one tick over the active set.
 * Snapshots and clears the set first; cells that still need work re-enqueue
 * themselves for the next tick. Processed bottom-up (higher vy first) so each
 * grain moves at most one cell per tick regardless of iteration.
 */
export function stepGravity(): void {
  if (_active.size === 0) return;
  const cells = Array.from(_active);
  _active.clear();
  cells.sort((a, b) => {
    const ay = (a / GRID_WIDTH) | 0;
    const by = (b / GRID_WIDTH) | 0;
    return ay !== by ? by - ay : a - b;
  });

  const dirty = newChangedRect();
  const grid = state.grid;
  for (const i of cells) {
    const vx = i % GRID_WIDTH;
    const vy = (i / GRID_WIDTH) | 0;
    const v = grid[i];
    if (v === GRAIN) settleGrain(vx, vy, dirty);
    else if (v === SOIL) collapseIfUnsupportedSoil(vx, vy, dirty);
  }
  if (dirty.maxVx >= 0) widenMaskDirty(dirty);
}

function settleGrain(vx: number, vy: number, dirty: ChangedRect): void {
  const grid = state.grid;
  const i = vy * GRID_WIDTH + vx;

  // Straight down.
  if (cellAtVoxel(vx, vy + 1) === AIR) {
    move(i, (vy + 1) * GRID_WIDTH + vx, vx, vy, vx, vy + 1, dirty);
    return;
  }

  // Diagonal repose slide — the side must also be open so grains cannot squeeze
  // through a solid corner. Randomised so slopes hold at an angle of repose.
  const canL = cellAtVoxel(vx - 1, vy + 1) === AIR && cellAtVoxel(vx - 1, vy) === AIR;
  const canR = cellAtVoxel(vx + 1, vy + 1) === AIR && cellAtVoxel(vx + 1, vy) === AIR;
  if ((canL || canR) && rng() < REPOSE_SLIDE_PROB) {
    const goLeft = canL && canR ? rng() < 0.5 : canL;
    const nx = goLeft ? vx - 1 : vx + 1;
    move(i, (vy + 1) * GRID_WIDTH + nx, vx, vy, nx, vy + 1, dirty);
    return;
  }

  // Resting on a solid surface — become stable substrate.
  grid[i] = SOIL;
  widen(dirty, vx, vy);
}

function move(
  fromIdx: number,
  toIdx: number,
  fx: number,
  fy: number,
  tx: number,
  ty: number,
  dirty: ChangedRect,
): void {
  const grid = state.grid;
  grid[toIdx] = GRAIN;
  grid[fromIdx] = AIR;
  markAround(fx, fy);
  markAround(tx, ty);
  widen(dirty, fx, fy);
  widen(dirty, tx, ty);
}

function collapseIfUnsupportedSoil(vx: number, vy: number, dirty: ChangedRect): void {
  if (solidNeighbours(vx, vy) > COHESION_MAX_ISOLATION) return;
  const i = vy * GRID_WIDTH + vx;
  state.grid[i] = GRAIN;
  markActive(vx, vy);
  markAround(vx, vy);
  widen(dirty, vx, vy);
}

/** Cells currently pending physics — exposed for tests and the debug HUD. */
export function activeCellCount(): number {
  return _active.size;
}

/** Enqueue a cell (and its neighbours) for the automaton. Used after a bulk
 *  external edit — e.g. tests placing cells directly, or a future "re-settle"
 *  tool — so the CA revisits the affected region. */
export function activateCell(vx: number, vy: number): void {
  markActive(vx, vy);
  markAround(vx, vy);
}

/** Run the automaton to quiescence (or `maxTicks`). Returns ticks consumed. */
export function settleToRest(maxTicks = 100000): number {
  let ticks = 0;
  while (_active.size > 0 && ticks < maxTicks) {
    stepGravity();
    ticks++;
  }
  return ticks;
}

// ─── Soil mask ────────────────────────────────────────────────────────────────
// Each solid voxel stamps an opaque circle slightly larger than half a voxel so
// neighbouring stamps merge into a smooth blob; the visible substrate edge stays
// curved even though the grid is coarse.
const VOXEL_MASK_RADIUS = VOXEL_SIZE * 0.9;

export function syncSoilMaskAll(): void {
  syncMaskRegion({ minVx: 0, maxVx: GRID_WIDTH - 1, minVy: 0, maxVy: GRID_HEIGHT - 1 });
  _maskDirty = newChangedRect();
}

/** Merge a changed rect into the pending mask-dirty region (no canvas work). */
function widenMaskDirty(rect: ChangedRect): void {
  if (rect.maxVx < rect.minVx) return;
  widen(_maskDirty, rect.minVx, rect.minVy);
  widen(_maskDirty, rect.maxVx, rect.maxVy);
}

/** Repaint the accumulated dirty region of the soil mask and clear it. Called
 *  once per rendered frame — the only point at which the mask touches canvas. */
export function flushMask(): void {
  if (_maskDirty.maxVx < _maskDirty.minVx) return;
  syncMaskRegion(_maskDirty);
  _maskDirty = newChangedRect();
}

function syncMaskRegion(rect: ChangedRect): void {
  const ctx = state.soilCtx;
  if (!ctx || rect.maxVx < rect.minVx) return;
  const pad = 1;
  const loVx = Math.max(0, rect.minVx - pad);
  const hiVx = Math.min(GRID_WIDTH - 1, rect.maxVx + pad);
  const loVy = Math.max(0, rect.minVy - pad);
  const hiVy = Math.min(GRID_HEIGHT - 1, rect.maxVy + pad);

  const x0 = loVx * VOXEL_SIZE;
  const y0 = loVy * VOXEL_SIZE;
  ctx.clearRect(x0, y0, (hiVx - loVx + 1) * VOXEL_SIZE, (hiVy - loVy + 1) * VOXEL_SIZE);

  ctx.fillStyle = '#fff';
  const grid = state.grid;
  for (let vy = loVy; vy <= hiVy; vy++) {
    const cy = (vy + 0.5) * VOXEL_SIZE;
    const row = vy * GRID_WIDTH;
    for (let vx = loVx; vx <= hiVx; vx++) {
      if (grid[row + vx] !== AIR) {
        ctx.beginPath();
        ctx.arc((vx + 0.5) * VOXEL_SIZE, cy, VOXEL_MASK_RADIUS, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/** Mask fill style. The mask is binary; colour comes from the gradient. */
export function soilFillStyle(): string {
  return '#fff';
}

/** Depth tint for the little soil ball an ant carries (matches the substrate). */
export function dirtColor(cy: number): string {
  const ratio = Math.max(0, Math.min(1, cy / HEIGHT));
  const g = Math.round(180 - 60 * ratio);
  const b = Math.round(255 - 25 * ratio);
  return `${g}, ${b}`;
}

// ─── Pheromone ────────────────────────────────────────────────────────────────
export function depositPheromone(x: number, y: number, amount: number): void {
  const vx = Math.floor(x / VOXEL_SIZE);
  const vy = Math.floor(y / VOXEL_SIZE);
  if (vx < 0 || vx >= GRID_WIDTH || vy < 0 || vy >= GRID_HEIGHT) return;
  const i = vy * GRID_WIDTH + vx;
  state.pheromone[i] = Math.min(1, state.pheromone[i] + amount);
}

export function getPheromone(x: number, y: number): number {
  const vx = Math.floor(x / VOXEL_SIZE);
  const vy = Math.floor(y / VOXEL_SIZE);
  if (vx < 0 || vx >= GRID_WIDTH || vy < 0 || vy >= GRID_HEIGHT) return 0;
  return state.pheromone[vy * GRID_WIDTH + vx];
}

export function evaporatePheromone(): void {
  const ph = state.pheromone;
  for (let i = 0; i < ph.length; i++) {
    if (ph[i] > 0) ph[i] *= PHEROMONE_DECAY;
  }
}
